import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { notify } from '../notifications/notification.model.js';
import { saveFile, uploadSingle } from '../kyc/storage.js';
import { sendBookingPhoto } from './booking.photo.js';
import { Booking } from './booking.model.js';
import { createBookingReview } from '../reviews/review.routes.js';
import { assertStatus, cancel, collectDues, move, newOtp, reportIssue, returnCharges, returnOtpValid, saveBooking } from './booking.service.js';
import { bookingView, bookingViews } from './booking.view.js';

export const ownerBookingRouter = Router();
ownerBookingRouter.use(requireRole('owner'));
ownerBookingRouter.param('id', validateId);
ownerBookingRouter.param('photoId', validateId);

// Unpaid bookings owner ko nahi dikhti
const mine = (req) => ({ ownerId: req.user._id, paidAt: { $ne: null } });
const find = async (req) => {
  const booking = await Booking.findOne({ _id: req.params.id, ...mine(req) });
  if (!booking) throw new ApiError(404, 'Booking not found');
  return booking;
};
const save = async (res, booking) => {
  await saveBooking(booking);
  await collectDues(booking._id);
  res.json({ success: true, data: await bookingView(await Booking.findById(booking._id), 'owner') });
};
const reasonBody = z.object({ reason: z.string().trim().min(1, 'Reason required').max(300) });
const inspectionBody = z.object({
  otp: z.string().length(4),
  odometer: z.number().int().min(0),
  fuelPercent: z.number().min(0).max(100),
});

// Attempt pehle atomically gina jata hai, taaki parallel guesses limit na tod sakein
async function checkOtp(booking, given, expected) {
  const counted = await Booking.updateOne({ _id: booking._id, otpAttempts: { $lt: 5 } }, { $inc: { otpAttempts: 1 } });
  if (!counted.modifiedCount) throw new ApiError(429, 'Too many wrong OTPs. Please contact support.');
  if (given !== expected) throw new ApiError(400, 'Incorrect OTP');
  booking.otpAttempts = 0;
  booking.markModified('otpAttempts');
}

ownerBookingRouter.get('/', async (req, res) => {
  const bookings = await Booking.find(mine(req)).sort({ createdAt: -1 }).limit(100);
  res.json({ success: true, data: await bookingViews(bookings, 'owner') });
});

ownerBookingRouter.get('/:id', async (req, res) => {
  res.json({ success: true, data: await bookingView(await find(req), 'owner') });
});

ownerBookingRouter.get('/:id/photos/:photoId', async (req, res) => sendBookingPhoto(res, await find(req), req.params.photoId));

ownerBookingRouter.post('/:id/accept', async (req, res) => {
  const booking = await find(req);
  assertStatus(booking, 'requested');
  if (booking.respondBy < new Date()) throw new ApiError(409, 'The time to respond has passed');
  booking.startOtp = newOtp();
  move(booking, 'confirmed', 'owner');
  await save(res, booking);
});

ownerBookingRouter.post('/:id/reject', async (req, res) => {
  const { reason } = reasonBody.parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'requested');
  cancel(booking, 'owner', reason, 100);
  booking.status = 'rejected';
  booking.history.at(-1).status = 'rejected';
  await save(res, booking);
});

ownerBookingRouter.post('/:id/cancel', async (req, res) => {
  const { reason } = reasonBody.parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'confirmed');
  cancel(booking, 'owner', reason, 100);
  await save(res, booking);
});

ownerBookingRouter.post('/:id/report-issue', async (req, res) => {
  const { reason } = reasonBody.parse(req.body);
  const booking = await find(req);
  await reportIssue(booking, 'owner', reason);
  res.json({ success: true, data: await bookingView(booking, 'owner') });
});

ownerBookingRouter.post('/:id/handover', async (req, res) => {
  const body = inspectionBody.parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'confirmed');
  const now = new Date();
  if (now < booking.start - 3_600_000) throw new ApiError(409, 'Handover is possible only from 1 hour before the start time');
  if (now > booking.end) throw new ApiError(409, 'The booking has ended, so handover is not possible');
  await checkOtp(booking, body.otp, booking.startOtp);
  booking.pickup = { at: now, odometer: body.odometer, fuelPercent: body.fuelPercent };
  booking.issue = undefined;
  move(booking, 'ongoing', 'owner');
  await save(res, booking);
});

ownerBookingRouter.post('/:id/return', async (req, res) => {
  const body = inspectionBody.parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'ongoing');
  if (body.odometer < booking.pickup.odometer) throw new ApiError(400, 'Odometer cannot be lower than at pickup');
  if (!returnOtpValid(booking)) throw new ApiError(409, 'Ask the user for a new return OTP');
  await checkOtp(booking, body.otp, booking.endOtp);
  const at = booking.endOtpAt;
  booking.dropoff = { at, odometer: body.odometer, fuelPercent: body.fuelPercent };
  booking.charges.push(...returnCharges(booking, body.odometer, at));
  move(booking, 'returned', 'owner');
  await save(res, booking);
});

ownerBookingRouter.post('/:id/charges', async (req, res) => {
  const body = z
    .object({
      type: z.enum(['damage', 'fuel', 'cleaning', 'other']),
      amount: z.number().int().min(100).max(100_000_000),
      note: z.string().trim().min(3).max(300),
    })
    .parse(req.body);
  const booking = await find(req);
  assertStatus(booking, 'returned');
  if (Date.now() - booking.dropoff.at >= booking.policy.returnReviewHours * 3_600_000) {
    throw new ApiError(409, 'The time to add charges has passed');
  }
  if (!booking.photos.some((p) => p.stage === 'return')) {
    throw new ApiError(400, 'Upload a return photo before adding a charge');
  }
  booking.charges.push(body);
  booking.reviewFrom = new Date(); // user ko har naye charge par poori window
  await save(res, booking);
  await notify([{ userId: booking.userId, audience: 'user', title: 'The owner added an extra charge. Review it, then confirm or dispute.', body: body.note, bookingId: booking._id }]);
});

ownerBookingRouter.post('/:id/photos', uploadSingle, async (req, res) => {
  const { stage } = z.object({ stage: z.enum(['pickup', 'return']) }).parse(req.body ?? {});
  const booking = await find(req);
  assertStatus(booking, ...(stage === 'pickup' ? ['confirmed', 'ongoing'] : ['ongoing', 'returned']));
  if (booking.photos.length >= 20) throw new ApiError(400, 'Max 20 photos');
  booking.photos.push({ stage, ...(await saveFile(req.file, 'bookings')) });
  await save(res, booking);
});

ownerBookingRouter.post('/:id/review', async (req, res) => {
  const booking = await find(req);
  const review = await createBookingReview({ booking, authorId: req.user._id, authorRole: 'owner', body: req.body });
  res.status(201).json({ success: true, data: review });
});

