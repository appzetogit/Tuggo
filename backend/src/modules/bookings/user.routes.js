import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { Car, PLAN_TYPES } from '../cars/car.model.js';
import { CarModel } from '../catalog/catalog.models.js';
import { commissionFor } from '../commission/commission.js';
import { KycDocument, kycStatus } from '../kyc/kyc.model.js';
import { isMock } from '../payments/gateway.js';
import { checkout } from '../payments/payment.routes.js';
import { payBookingFromWallet, settlePayment, startPayment } from '../payments/payment.service.js';
import { balanceOf } from '../wallet/wallet.js';
import { endOf, MAX_UNITS, quote } from '../pricing/pricing.js';
import { distanceKm, getSettings, radiusFor } from '../settings/radius.js';
import { findVisibleCar } from '../search/visibility.js';
import { busyCarIds, withCarLock } from './availability.js';
import { Booking } from './booking.model.js';
import { createBookingReview } from '../reviews/review.routes.js';
import { assertStatus, cancel, collectDues, complete, move, newOtp, overdueFilter, reportIssue, RETURN_OTP_MINUTES, saveBooking, userRefundPercent } from './booking.service.js';
import { sendBookingPhoto } from './booking.photo.js';
import { bookingView, bookingViews } from './booking.view.js';

export const userBookingRouter = Router();
userBookingRouter.use(requireRole('user'));
userBookingRouter.param('id', validateId);
userBookingRouter.param('photoId', validateId);

const find = async (req) => {
  const booking = await Booking.findOne({ _id: req.params.id, userId: req.user._id });
  if (!booking) throw new ApiError(404, 'Booking not found');
  return booking;
};
const send = async (res, booking, status = 200) =>
  res.status(status).json({ success: true, data: await bookingView(booking, 'user') });

userBookingRouter.get('/', async (req, res) => {
  const bookings = await Booking.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100);
  res.json({ success: true, data: await bookingViews(bookings, 'user') });
});

userBookingRouter.get('/:id', async (req, res) => send(res, await find(req)));

userBookingRouter.get('/:id/photos/:photoId', async (req, res) => sendBookingPhoto(res, await find(req), req.params.photoId));

userBookingRouter.post('/', async (req, res) => {
  const body = z
    .object({
      carId: z.string().regex(/^[a-f\d]{24}$/i),
      plan: z.enum(PLAN_TYPES),
      qty: z.number().int().min(1),
      start: z.coerce.date().refine((d) => d > new Date(), 'Start time must be in the future'),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .refine((b) => b.qty <= MAX_UNITS[b.plan], { path: ['qty'], message: 'Quantity is too high' })
    .parse(req.body);
  const end = endOf(body.plan, body.qty, body.start);

  const docs = await KycDocument.find({ userId: req.user._id });
  if (kycStatus('user', docs) !== 'approved') throw new ApiError(403, 'Your KYC must be approved before booking');
  if (docs.find((d) => d.type === 'driving_licence').expiry < end) {
    throw new ApiError(400, 'Your driving licence expires before the booking ends');
  }

  if (await Booking.exists({ userId: req.user._id, ...overdueFilter() })) {
    throw new ApiError(409, 'Please pay your pending dues first');
  }

  const car = await findVisibleCar(body.carId, end);
  if (!car) throw new ApiError(404, 'Car is not available');
  if (car.ownerId.equals(req.user._id)) throw new ApiError(400, 'You cannot book your own car');

  const [lng, lat] = car.location.coordinates;
  const rule = await radiusFor(body, Number.MAX_SAFE_INTEGER);
  if (!rule.serviceable) throw new ApiError(400, 'Service is not available in your area');
  if (distanceKm(body, { lat, lng }) > rule.maxRadiusKm) throw new ApiError(400, 'This car is outside your area');

  const settings = await getSettings();
  const base = quote(car, body);
  const tax = Math.round((base.rent * settings.taxPercent) / 100);
  const firstTax = Math.round((base.installments[0].amount * settings.taxPercent) / 100);
  // Late fee ka hourly rate: hourly plan, warna daily/24, warna booking ka average
  const { hourly: perHour, daily: perDay } = car.plans;
  const lateHourRate = Math.round(
    perHour?.price ?? (perDay?.price ? perDay.price / 24 : base.rent / ((end - body.start) / 3_600_000)),
  );
  const price = {
    rate: base.rate,
    rent: base.rent,
    taxPercent: settings.taxPercent,
    tax,
    deposit: base.deposit,
    total: base.total + tax,
    payableNow: base.payableNow + firstTax,
    installments: base.installments,
    kmLimit: base.kmLimit,
    extraKmRate: base.extraKmRate,
    lateHourRate,
  };
  const commission = {
    ...(await commissionFor(await CarModel.findById(car.modelId), settings)),
    onCharges: settings.commissionOnCharges,
  };
  const policy = Object.fromEntries(
    ['freeCancelHours', 'lateCancelHours', 'lateCancelRefundPercent', 'lateGraceMinutes', 'lateFeeMultiplier', 'returnReviewHours']
      .map((key) => [key, settings[key]]),
  );

  const booking = await withCarLock(car._id, async (session) => {
    if (!(await Car.exists({ _id: car._id, status: 'approved' }).session(session))) {
      throw new ApiError(404, 'Car is not available');
    }
    const pending = await Booking.exists({
      userId: req.user._id,
      status: 'payment_pending',
      holdExpiresAt: { $gt: new Date() },
    }).session(session);
    if (pending) throw new ApiError(409, 'Complete or cancel your pending-payment booking first');
    const busy = await busyCarIds({ start: body.start, end, bufferMinutes: settings.bookingBufferMinutes, carId: car._id, session });
    if (busy.length) throw new ApiError(409, 'The car is not available for this time');

    const doc = new Booking({
      userId: req.user._id,
      ownerId: car.ownerId,
      carId: car._id,
      plan: body.plan,
      qty: body.qty,
      start: body.start,
      end,
      price,
      dues: price.installments.slice(1).map((i) => ({
        kind: 'installment',
        dueDate: i.dueDate,
        amount: i.amount + Math.round((i.amount * price.taxPercent) / 100),
      })),
      commission,
      policy,
      instantBooking: car.instantBooking,
      holdExpiresAt: new Date(Date.now() + settings.paymentHoldMinutes * 60_000),
    });
    move(doc, 'payment_pending', 'user');
    await doc.save({ session });
    return doc;
  });
  await send(res, booking, 201);
});

const assertPayable = (booking) => {
  assertStatus(booking, 'payment_pending');
  if (booking.holdExpiresAt < new Date()) throw new ApiError(409, 'The payment window has expired');
};

userBookingRouter.post('/:id/pay', async (req, res) => {
  const { useWallet } = z.object({ useWallet: z.boolean().default(false) }).parse(req.body ?? {});
  const booking = await find(req);
  assertPayable(booking);
  const total = booking.price.payableNow;
  let walletAmount = useWallet ? Math.min(await balanceOf(req.user._id), total) : 0;
  if (walletAmount === total) {
    await payBookingFromWallet(booking._id);
    return res.json({ success: true, data: { paid: true, booking: await bookingView(await find(req), 'user') } });
  }
  walletAmount = Math.min(walletAmount, total - 100); // gateway ka minimum ₹1
  const payment = await startPayment({
    userId: req.user._id, purpose: 'booking', bookingId: booking._id, amount: total - walletAmount, walletAmount,
  });
  res.status(201).json({ success: true, data: { paid: false, walletAmount, checkout: checkout(payment) } });
});

// Development shortcut (sirf mock gateway)
userBookingRouter.post('/:id/pay-mock', async (req, res) => {
  if (!isMock()) throw new ApiError(404, 'Not found');
  const booking = await find(req);
  assertPayable(booking);
  const payment = await startPayment({
    userId: req.user._id, purpose: 'booking', bookingId: booking._id, amount: booking.price.payableNow,
  });
  await settlePayment(payment._id, `pay_mock_${payment._id}`);
  await send(res, await find(req));
});

userBookingRouter.post('/:id/pay-dues', async (req, res) => {
  const booking = await find(req);
  await collectDues(booking._id);
  const fresh = await find(req);
  if (fresh.dues.some((d) => !d.paidAt && d.dueDate <= new Date())) {
    throw new ApiError(409, 'Insufficient wallet balance. Please top up first.');
  }
  await send(res, fresh);
});

userBookingRouter.post('/:id/cancel', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().max(300).default('Cancelled by user') }).parse(req.body ?? {});
  const booking = await find(req);
  assertStatus(booking, 'payment_pending', 'requested', 'confirmed');
  if (booking.status === 'confirmed' && booking.start <= new Date()) {
    throw new ApiError(409, 'The start time has passed. If you did not get the car, report a problem.');
  }
  cancel(booking, 'user', reason, userRefundPercent(booking));
  await saveBooking(booking);
  await send(res, booking);
});

userBookingRouter.post('/:id/report-issue', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const booking = await find(req);
  await reportIssue(booking, 'user', reason);
  await send(res, booking);
});

// "Gaadi lauta raha hoon": yahi time return time banta hai
userBookingRouter.post('/:id/return-otp', async (req, res) => {
  const booking = await find(req);
  assertStatus(booking, 'ongoing');
  booking.endOtp = newOtp();
  booking.endOtpAt = new Date();
  await booking.save();
  res.json({ success: true, data: { endOtp: booking.endOtp, validMinutes: RETURN_OTP_MINUTES } });
});

userBookingRouter.post('/:id/confirm-return', async (req, res) => {
  const booking = await find(req);
  assertStatus(booking, 'returned');
  complete(booking, 'user');
  await saveBooking(booking);
  await collectDues(booking._id);
  await send(res, await find(req));
});

userBookingRouter.post('/:id/dispute', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'returned');
  booking.dispute = { reason, at: new Date() };
  move(booking, 'disputed', 'user', reason);
  await saveBooking(booking);
  await send(res, booking);
});

userBookingRouter.post('/:id/review', async (req, res) => {
  const booking = await find(req);
  const review = await createBookingReview({ booking, authorId: req.user._id, authorRole: 'user', body: req.body });
  res.status(201).json({ success: true, data: review });
});
