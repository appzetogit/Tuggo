import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;

// Har booking se owner ki kamai ki ek hi entry (paise me)
const earningSchema = new mongoose.Schema(
  {
    ownerId: { type: ObjectId, ref: 'User', required: true, index: true },
    bookingId: { type: ObjectId, ref: 'Booking', required: true, unique: true },
    type: { type: String, enum: ['trip', 'cancellation'], required: true },
    gross: { type: Number, required: true },
    commission: { type: Number, required: true }, // admin ka hissa
    amount: { type: Number, required: true }, // owner ka hissa
    availableAt: { type: Date, required: true },
    payoutId: { type: ObjectId, default: null, index: true },
  },
  { timestamps: true },
);

const payoutSchema = new mongoose.Schema(
  {
    ownerId: { type: ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true },
    count: { type: Number, required: true },
    bank: { type: Mixed, required: true }, // banane ke time ka snapshot
    status: { type: String, enum: ['pending', 'paid', 'cancelled'], default: 'pending' },
    utr: { type: String, index: { unique: true, sparse: true } },
    paidAt: Date,
  },
  { timestamps: true },
);

export const Earning = mongoose.model('Earning', earningSchema);
export const Payout = mongoose.model('Payout', payoutSchema);
