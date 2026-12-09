import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    purpose: { type: String, enum: ['topup', 'booking'], required: true },
    bookingId: ObjectId,
    amount: { type: Number, required: true }, // gateway se aane wala paise
    walletAmount: { type: Number, default: 0 },
    gateway: { type: String, required: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String, index: { unique: true, sparse: true } },
    status: { type: String, enum: ['created', 'paid'], default: 'created' },
    note: String,
  },
  { timestamps: true },
);

export const Payment = mongoose.model('Payment', paymentSchema);
