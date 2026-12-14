import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';

const { ObjectId } = mongoose.Schema.Types;

const walletSchema = new mongoose.Schema(
  { userId: { type: ObjectId, required: true, unique: true }, balance: { type: Number, default: 0, min: 0 } },
  { timestamps: true },
);

// Ledger: entry kabhi edit/delete nahi hoti. `key` unique hai, isliye ek kaam do baar paisa nahi hilata
const txnSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true }, // paise; credit +, debit -
    balanceAfter: { type: Number, required: true },
    kind: { type: String, enum: ['topup', 'booking', 'refund', 'deposit_refund', 'due', 'adjustment'], required: true },
    bookingId: ObjectId,
    note: String,
    key: { type: String, required: true, unique: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const Wallet = mongoose.model('Wallet', walletSchema);
export const WalletTxn = mongoose.model('WalletTxn', txnSchema);

export const balanceOf = async (userId, session = null) =>
  (await Wallet.findOne({ userId }).session(session))?.balance ?? 0;

// Hamesha transaction ke andar chalayein
export async function applyTxn({ userId, amount, kind, key, bookingId, note }, session) {
  if (!amount || (await WalletTxn.exists({ key }).session(session))) return null;
  const wallet = await Wallet.findOneAndUpdate(
    amount < 0 ? { userId, balance: { $gte: -amount } } : { userId },
    { $inc: { balance: amount } },
    { upsert: amount > 0, returnDocument: 'after', session },
  );
  if (!wallet) throw new ApiError(409, 'Insufficient wallet balance');
  const [txn] = await WalletTxn.create([{ userId, amount, kind, key, bookingId, note, balanceAfter: wallet.balance }], { session });
  return txn;
}
