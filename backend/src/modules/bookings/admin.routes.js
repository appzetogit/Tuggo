import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Review } from '../reviews/review.model.js';
import { User } from '../users/user.model.js';
import { Booking, CHARGE_TYPES, STATUSES } from './booking.model.js';
import { assertStatus, cancel, collectDues, complete, move, overdueFilter, returnCharges, saveBooking } from './booking.service.js';
import { bookingView } from './booking.view.js';
import { bookingPhotoPath } from './owner.routes.js';

export const adminBookingRouter = Router();
adminBookingRouter.use(requireAdmin, permit('bookings'));
adminBookingRouter.param('id', validateId);
adminBookingRouter.param('photoId', validateId);

const find = async (id) => {
  const booking = await Booking.findById(id);
  if (!booking) throw new ApiError(404, 'Booking not found');
  return booking;
};
const save = async (res, booking) => {
  await saveBooking(booking);
  await collectDues(booking._id);
  res.json({ success: true, data: await bookingView(await find(booking._id), 'admin') });
};

adminBookingRouter.get('/', async (req, res) => {
  const query = z
    .object({
      status: z.enum(STATUSES).optional(),
      attention: z.enum(['true']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .parse(req.query);
  const filter = query.status ? { status: query.status } : {};
  if (query.attention) {
    const now = new Date();
    filter.$or = [
      { status: 'confirmed', start: { $lt: new Date(now - 2 * 3_600_000) } }, // pickup nahi hua
      { status: 'ongoing', end: { $lt: now } }, // car wapas nahi aayi
      { status: 'disputed' },
      { status: 'confirmed', issue: { $ne: null } }, // handover ki shikayat
      overdueFilter(now), // paisa baaki
    ];
  }
  const [bookings, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    Booking.countDocuments(filter),
  ]);
  const items = await Promise.all(bookings.map((b) => bookingView(b, 'admin')));
  res.json({ success: true, data: { items, total, page: query.page, limit: query.limit } });
});

adminBookingRouter.get('/:id', async (req, res) => {
  const booking = await find(req.params.id);
  const [view, reviews] = await Promise.all([
    bookingView(booking, 'admin'),
    Review.find({ bookingId: booking._id })
      .sort({ createdAt: 1 })
      .populate({ path: 'authorId', model: User, select: 'name phone' }),
  ]);
  res.json({
    success: true,
    data: {
      ...view,
      reviews: reviews.map((r) => ({
        id: r._id,
        authorRole: r.authorRole,
        authorName: r.authorId?.name || r.authorId?.phone || r.authorRole,
        rating: r.rating,
        comment: r.comment,
        tags: r.tags ?? [],
        reply: r.reply?.text ? r.reply : null,
        status: r.status,
        createdAt: r.createdAt,
      })),
    },
  });
});

adminBookingRouter.get('/:id/photos/:photoId', async (req, res) => {
  const photo = (await find(req.params.id)).photos.id(req.params.photoId);
  if (!photo) throw new ApiError(404, 'Photo not found');
  res.type(photo.mime).set('Cache-Control', 'no-store');
  res.sendFile(bookingPhotoPath(photo), { dotfiles: 'allow' });
});

adminBookingRouter.post('/:id/cancel', async (req, res) => {
  const body = z
    .object({ reason: z.string().trim().min(1, 'Reason required').max(300), refundPercent: z.number().min(0).max(100) })
    .parse(req.body);
  const booking = await find(req.params.id);
  assertStatus(booking, 'payment_pending', 'requested', 'confirmed');
  cancel(booking, 'admin', body.reason, body.refundPercent);
  await audit(req, 'booking.cancel', 'Booking', booking._id, body);
  await save(res, booking);
});

// Car wapas aa gayi par OTP wala return nahi ho paya
adminBookingRouter.post('/:id/force-return', async (req, res) => {
  const body = z
    .object({
      odometer: z.number().int().min(0),
      fuelPercent: z.number().min(0).max(100),
      returnedAt: z.coerce.date().refine((d) => d <= new Date(), 'Return time future me nahi ho sakta'),
      note: z.string().trim().min(3, 'Note required').max(500),
    })
    .parse(req.body);
  const booking = await find(req.params.id);
  assertStatus(booking, 'ongoing');
  if (body.odometer < booking.pickup.odometer) throw new ApiError(400, 'Odometer pickup se kam nahi ho sakta');
  if (body.returnedAt < booking.pickup.at) throw new ApiError(400, 'Return time pickup se pehle nahi ho sakta');
  booking.dropoff = { at: body.returnedAt, odometer: body.odometer, fuelPercent: body.fuelPercent };
  booking.charges.push(...returnCharges(booking, body.odometer, body.returnedAt));
  move(booking, 'returned', 'admin', body.note);
  await audit(req, 'booking.force_return', 'Booking', booking._id, body);
  await save(res, booking);
});

// Dispute ya returned booking: admin final charges tay karke band karta hai
adminBookingRouter.post('/:id/resolve', async (req, res) => {
  const body = z
    .object({
      note: z.string().trim().min(1, 'Note required').max(500),
      charges: z.array(
        z.object({ type: z.enum(CHARGE_TYPES), amount: z.number().int().min(0), note: z.string().max(300).optional() }),
      ),
    })
    .parse(req.body);
  const booking = await find(req.params.id);
  assertStatus(booking, 'disputed', 'returned');
  const before = booking.charges.map((c) => ({ type: c.type, amount: c.amount }));
  booking.charges = body.charges.filter((c) => c.amount > 0);
  complete(booking, 'admin', body.note);
  await audit(req, 'booking.resolve', 'Booking', booking._id, { note: body.note, before, after: body.charges });
  await save(res, booking);
});
