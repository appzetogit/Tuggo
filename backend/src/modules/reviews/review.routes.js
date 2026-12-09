import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin, requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Booking } from '../bookings/booking.model.js';
import { Car } from '../cars/car.model.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { notify } from '../notifications/notification.model.js';
import { User } from '../users/user.model.js';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUS,
  Feedback,
  REVIEW_STATUS,
  REVIEW_TAGS,
  Review,
  ratingSummaryFor,
} from './review.model.js';

const reviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
  tags: z.array(z.enum(REVIEW_TAGS)).max(6).optional().default([]),
});

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const serializeReview = (r, { includeModeration = false } = {}) => ({
  id: r._id,
  bookingId: r.bookingId,
  carId: r.carId?._id ?? r.carId,
  authorRole: r.authorRole,
  rating: r.rating,
  comment: r.comment,
  tags: r.tags ?? [],
  reply: r.reply?.text ? { text: r.reply.text, at: r.reply.at } : null,
  status: r.status,
  createdAt: r.createdAt,
  ...(r.authorId?.name !== undefined && {
    author: {
      id: r.authorId._id,
      name: r.authorId.name || (r.authorRole === 'owner' ? 'Owner' : 'Renter'),
      ...(includeModeration && { phone: r.authorId.phone }),
    },
  }),
  ...(includeModeration && r.targetUserId?.name !== undefined && {
    targetUser: {
      id: r.targetUserId._id,
      name: r.targetUserId.name || '—',
      phone: r.targetUserId.phone,
    },
  }),
  ...(includeModeration && r.carId?.regNo !== undefined && {
    car: {
      id: r.carId._id,
      regNo: r.carId.regNo,
      name: r.carId.modelId
        ? `${r.carId.modelId.brandId?.name ?? ''} ${r.carId.modelId.name ?? ''}`.trim()
        : undefined,
    },
  }),
  ...(includeModeration && {
    moderationNote: r.moderationNote ?? '',
    moderatedAt: r.moderatedAt ?? null,
  }),
});

/**
 * Create a booking review for either the renter ('user') or owner ('owner').
 * @param {object} opts
 */
export async function createBookingReview({ booking, authorId, authorRole, body }) {
  const input = reviewBody.parse(body);
  if (booking.status !== 'completed') {
    throw new ApiError(409, 'Only completed bookings can be reviewed');
  }
  const exists = await Review.exists({ bookingId: booking._id, authorRole });
  if (exists) throw new ApiError(409, 'You have already reviewed this booking');

  const targetUserId = authorRole === 'user' ? booking.ownerId : booking.userId;
  const review = await Review.create({
    bookingId: booking._id,
    carId: booking.carId,
    authorId,
    authorRole,
    targetUserId,
    rating: input.rating,
    comment: input.comment,
    tags: [...new Set(input.tags)],
  });

  await notify([
    {
      userId: targetUserId,
      audience: authorRole === 'user' ? 'owner' : 'user',
      bookingId: booking._id,
      carId: booking.carId,
      title: `New ${input.rating}-star trip review`,
      body: input.comment || undefined,
    },
  ]);

  return serializeReview(review);
}

/**
 * Fetch published reviews and rating summary for a car (used by User Car Detail & Owner).
 */
export async function listCarReviews(carId, rawQuery) {
  const { page, limit } = pageQuery.parse(rawQuery);
  const filter = { carId, authorRole: 'user', status: 'published' };
  const [items, total, summaryMap] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'authorId', model: User, select: 'name' }),
    Review.countDocuments(filter),
    ratingSummaryFor([carId]),
  ]);
  return {
    items: items.map((r) => serializeReview(r)),
    summary: summaryMap.get(String(carId)) ?? { average: 0, count: 0 },
    total,
    page,
    limit,
  };
}

export const userReviewRouter = Router();
userReviewRouter.use(requireRole('user'));
userReviewRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const filter = { authorId: req.user._id, authorRole: 'user' };
  const [items, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Review.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items: items.map((r) => serializeReview(r)), total, page, limit } });
});

export const ownerReviewRouter = Router();
ownerReviewRouter.use(requireRole('owner'));
ownerReviewRouter.param('id', validateId);

ownerReviewRouter.get('/', async (req, res) => {
  const query = pageQuery
    .extend({ carId: z.string().regex(/^[a-f\d]{24}$/i).optional() })
    .parse(req.query);
  const filter = { targetUserId: req.user._id, authorRole: 'user', status: 'published' };
  if (query.carId) filter.carId = query.carId;
  const [items, total, avgRows] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate({ path: 'authorId', model: User, select: 'name' }),
    Review.countDocuments(filter),
    Review.aggregate([
      {
        $match: {
          targetUserId: req.user._id,
          authorRole: 'user',
          status: 'published',
          ...(query.carId && { carId: new mongoose.Types.ObjectId(query.carId) }),
        },
      },
      { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]),
  ]);
  const summary = avgRows[0]
    ? { average: Math.round(avgRows[0].avg * 10) / 10, count: avgRows[0].count }
    : { average: 0, count: 0 };
  res.json({ success: true, data: { items: items.map((r) => serializeReview(r)), summary, total, page: query.page, limit: query.limit } });
});

ownerReviewRouter.post('/:id/reply', async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(2, 'Reply text required').max(1000) }).parse(req.body);
  const review = await Review.findOne({ _id: req.params.id, targetUserId: req.user._id, authorRole: 'user' });
  if (!review) throw new ApiError(404, 'Review not found');
  if (review.status === 'hidden') throw new ApiError(409, 'Cannot reply to a hidden review');
  review.reply = { text, at: new Date() };
  await review.save();
  await notify([
    {
      userId: review.authorId,
      audience: 'user',
      bookingId: review.bookingId,
      carId: review.carId,
      title: 'Owner replied to your review',
      body: text,
    },
  ]);
  res.json({ success: true, data: serializeReview(review) });
});

const feedbackBody = z.object({
  category: z.enum(FEEDBACK_CATEGORIES).default('other'),
  rating: z.number().int().min(1).max(5).optional(),
  subject: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().min(5, 'Feedback message must be at least 5 characters').max(2000),
  bookingId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

const serializeFeedback = (f, includeUser = false) => ({
  id: f._id,
  role: f.role,
  category: f.category,
  rating: f.rating ?? null,
  subject: f.subject,
  message: f.message,
  bookingId: f.bookingId ?? null,
  status: f.status,
  adminNote: f.adminNote ?? '',
  reviewedAt: f.reviewedAt ?? null,
  createdAt: f.createdAt,
  ...(includeUser && f.userId?.name !== undefined && {
    user: { id: f.userId._id, name: f.userId.name || '—', phone: f.userId.phone },
  }),
});

export function feedbackRouter(role) {
  const router = Router();
  router.use(requireRole(role));

  router.get('/', async (req, res) => {
    const { page, limit } = pageQuery.parse(req.query);
    const filter = { userId: req.user._id, role };
    const [items, total] = await Promise.all([
      Feedback.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      Feedback.countDocuments(filter),
    ]);
    res.json({ success: true, data: { items: items.map((f) => serializeFeedback(f)), total, page, limit } });
  });

  router.post('/', async (req, res) => {
    const body = feedbackBody.parse(req.body);
    if (body.bookingId) {
      const ownerField = role === 'owner' ? 'ownerId' : 'userId';
      const owned = await Booking.exists({ _id: body.bookingId, [ownerField]: req.user._id });
      if (!owned) throw new ApiError(404, 'Booking not found');
    }
    const created = await Feedback.create({ ...body, userId: req.user._id, role });
    res.status(201).json({ success: true, data: serializeFeedback(created) });
  });

  return router;
}

export const adminReviewRouter = Router();
adminReviewRouter.use(requireAdmin, permit('reviews'));
adminReviewRouter.param('id', validateId);

const adminPopulate = [
  { path: 'authorId', model: User, select: 'name phone' },
  { path: 'targetUserId', model: User, select: 'name phone' },
  {
    path: 'carId',
    model: Car,
    select: 'regNo modelId',
    populate: { path: 'modelId', model: CarModel, select: 'name brandId', populate: { path: 'brandId', model: Brand, select: 'name' } },
  },
];

adminReviewRouter.get('/', async (req, res) => {
  const query = pageQuery
    .extend({
      authorRole: z.enum(['user', 'owner']).optional(),
      status: z.enum(REVIEW_STATUS).optional(),
      rating: z.coerce.number().int().min(1).max(5).optional(),
    })
    .parse(req.query);

  const filter = {
    ...(query.authorRole && { authorRole: query.authorRole }),
    ...(query.status && { status: query.status }),
    ...(query.rating && { rating: query.rating }),
  };

  const [items, total, avgRows, publishedCount, hiddenCount] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate(adminPopulate),
    Review.countDocuments(filter),
    Review.aggregate([
      { $match: { authorRole: 'user', status: 'published' } },
      { $group: { _id: null, avg: { $avg: '$rating' } } },
    ]),
    Review.countDocuments({ status: 'published' }),
    Review.countDocuments({ status: 'hidden' }),
  ]);

  res.json({
    success: true,
    data: {
      items: items.map((r) => serializeReview(r, { includeModeration: true })),
      total,
      page: query.page,
      limit: query.limit,
      stats: {
        averageRating: avgRows[0] ? Math.round(avgRows[0].avg * 10) / 10 : 0,
        publishedCount,
        hiddenCount,
      },
    },
  });
});

adminReviewRouter.patch('/:id', async (req, res) => {
  const body = z
    .object({
      status: z.enum(REVIEW_STATUS),
      moderationNote: z.string().trim().max(500).optional(),
    })
    .parse(req.body);
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, 'Review not found');

  review.status = body.status;
  if (body.moderationNote !== undefined) review.moderationNote = body.moderationNote;
  review.moderatedAt = new Date();
  review.moderatedBy = req.admin._id;
  await review.save();

  await audit(req, 'review.moderate', 'Review', review._id, body);
  await review.populate(adminPopulate);
  res.json({ success: true, data: serializeReview(review, { includeModeration: true }) });
});

export const adminFeedbackRouter = Router();
adminFeedbackRouter.use(requireAdmin, permit('reviews'));
adminFeedbackRouter.param('id', validateId);

adminFeedbackRouter.get('/', async (req, res) => {
  const query = pageQuery
    .extend({
      status: z.enum(FEEDBACK_STATUS).optional(),
      category: z.enum(FEEDBACK_CATEGORIES).optional(),
      role: z.enum(['user', 'owner']).optional(),
    })
    .parse(req.query);

  const filter = {
    ...(query.status && { status: query.status }),
    ...(query.category && { category: query.category }),
    ...(query.role && { role: query.role }),
  };

  const [items, total, newCount, reviewedCount, resolvedCount] = await Promise.all([
    Feedback.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate({ path: 'userId', model: User, select: 'name phone' }),
    Feedback.countDocuments(filter),
    Feedback.countDocuments({ status: 'new' }),
    Feedback.countDocuments({ status: 'reviewed' }),
    Feedback.countDocuments({ status: 'resolved' }),
  ]);

  res.json({
    success: true,
    data: {
      items: items.map((f) => serializeFeedback(f, true)),
      total,
      page: query.page,
      limit: query.limit,
      stats: { newCount, reviewedCount, resolvedCount },
    },
  });
});

adminFeedbackRouter.patch('/:id', async (req, res) => {
  const body = z
    .object({
      status: z.enum(FEEDBACK_STATUS),
      adminNote: z.string().trim().max(1000).optional(),
    })
    .parse(req.body);
  const feedback = await Feedback.findById(req.params.id);
  if (!feedback) throw new ApiError(404, 'Feedback not found');

  feedback.status = body.status;
  if (body.adminNote !== undefined) feedback.adminNote = body.adminNote;
  feedback.reviewedBy = req.admin._id;
  feedback.reviewedAt = new Date();
  await feedback.save();

  await audit(req, 'feedback.update', 'Feedback', feedback._id, body);
  await feedback.populate({ path: 'userId', model: User, select: 'name phone' });
  res.json({ success: true, data: serializeFeedback(feedback, true) });
});
