import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, required: true },
    audience: { type: String, enum: ['user', 'owner'], required: true },
    title: { type: String, required: true },
    body: String,
    bookingId: ObjectId,
    carId: ObjectId,
    readAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ userId: 1, audience: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', schema);

// Local mode me sirf in-app; push/SMS provider baad me yahin judega
export const notify = (items, session) =>
  items.length ? Notification.insertMany(items, session ? { session } : {}) : null;
