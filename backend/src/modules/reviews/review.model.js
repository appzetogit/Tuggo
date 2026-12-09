import mongoose from 'mongoose';

export const REVIEW_TAGS = [
  'clean',
  'well_maintained',
  'smooth_pickup',
  'on_time',
  'polite',
  'value_for_money',
];
export const REVIEW_STATUS = ['published', 'hidden'];
export const FEEDBACK_CATEGORIES = ['bug', 'feature', 'service', 'other'];
export const FEEDBACK_STATUS = ['new', 'reviewed', 'resolved'];

const { ObjectId } = mongoose.Schema.Types;

const reviewSchema = new mongoose.Schema(
  {
    bookingId: { type: ObjectId, ref: 'Booking', required: true },
    carId: { type: ObjectId, ref: 'Car', required: true, index: true },
    authorId: { type: ObjectId, ref: 'User', required: true },
    authorRole: { type: String, enum: ['user', 'owner'], required: true },
    targetUserId: { type: ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000, default: '' },
    tags: [{ type: String, enum: REVIEW_TAGS }],
    reply: {
      text: { type: String, trim: true, maxlength: 1000 },
      at: Date,
    },
    status: { type: String, enum: REVIEW_STATUS, default: 'published', index: true },
    moderationNote: { type: String, trim: true, maxlength: 500 },
    moderatedAt: Date,
    moderatedBy: { type: ObjectId, ref: 'Admin' },
  },
  { timestamps: true },
);

reviewSchema.index({ bookingId: 1, authorRole: 1 }, { unique: true });
reviewSchema.index({ carId: 1, authorRole: 1, status: 1, createdAt: -1 });

export const Review = mongoose.model('Review', reviewSchema);

const feedbackSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['user', 'owner'], required: true },
    category: { type: String, enum: FEEDBACK_CATEGORIES, default: 'other', index: true },
    rating: { type: Number, min: 1, max: 5 },
    subject: { type: String, trim: true, maxlength: 120, default: '' },
    message: { type: String, trim: true, required: true, maxlength: 2000 },
    bookingId: { type: ObjectId, ref: 'Booking' },
    status: { type: String, enum: FEEDBACK_STATUS, default: 'new', index: true },
    adminNote: { type: String, trim: true, maxlength: 1000, default: '' },
    reviewedBy: { type: ObjectId, ref: 'Admin' },
    reviewedAt: Date,
  },
  { timestamps: true },
);

feedbackSchema.index({ status: 1, createdAt: -1 });

export const Feedback = mongoose.model('Feedback', feedbackSchema);

/**
 * Aggregate published user-to-car ratings for a list of car IDs.
 * @param {Array<mongoose.Types.ObjectId|string>} carIds
 * @returns {Promise<Map<string, { average: number, count: number }>>}
 */
export async function ratingSummaryFor(carIds) {
  const ids = carIds.map((id) => new mongoose.Types.ObjectId(id));
  if (!ids.length) return new Map();
  const rows = await Review.aggregate([
    { $match: { carId: { $in: ids }, authorRole: 'user', status: 'published' } },
    { $group: { _id: '$carId', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  return new Map(
    rows.map((r) => [String(r._id), { average: Math.round(r.avg * 10) / 10, count: r.count }]),
  );
}
