import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { Booking } from '../bookings/booking.model.js';
import { User } from '../users/user.model.js';
import { Earning, Payout } from './models.js';

// Jab tak user se poora paisa nahi aaya, owner ko payout nahi
export async function heldForDues(match = {}) {
  const ids = await Earning.distinct('bookingId', { ...match, payoutId: null });
  const held = await Booking.distinct('_id', { _id: { $in: ids }, status: { $ne: 'cancelled' }, dues: { $elemMatch: { paidAt: null } } });
  return new Set(held.map(String));
}

export async function balances(ownerId, now = new Date()) {
  const match = ownerId ? { ownerId } : {};
  const [open, held, inPayout] = await Promise.all([
    Earning.find({ ...match, payoutId: null }),
    heldForDues(match),
    Payout.find(match),
  ]);
  const owners = new Map();
  const of = (id) => {
    const key = String(id);
    if (!owners.has(key)) owners.set(key, { ownerId: key, available: 0, onHold: 0, processing: 0, paid: 0 });
    return owners.get(key);
  };
  for (const e of open) {
    of(e.ownerId)[e.availableAt <= now && !held.has(String(e.bookingId)) ? 'available' : 'onHold'] += e.amount;
  }
  for (const p of inPayout) {
    if (p.status !== 'cancelled') of(p.ownerId)[p.status === 'paid' ? 'paid' : 'processing'] += p.amount;
  }
  return [...owners.values()];
}

export async function createPayout(ownerId) {
  const owner = await User.findById(ownerId);
  if (!owner || owner.status !== 'active') throw new ApiError(400, 'Owner account active nahi hai');
  if (!owner.bank?.accountNumber) throw new ApiError(400, 'Owner ne bank details nahi di hain');
  const held = [...(await heldForDues({ ownerId: owner._id }))];

  return mongoose.connection.transaction(async (session) => {
    const payoutId = new mongoose.Types.ObjectId();
    // Pehle entries claim hoti hain, isliye do admin ek hi paisa do baar nahi bana sakte
    await Earning.updateMany(
      { ownerId: owner._id, payoutId: null, availableAt: { $lte: new Date() }, bookingId: { $nin: held } },
      { payoutId },
      { session },
    );
    const claimed = await Earning.find({ payoutId }).session(session);
    const amount = claimed.reduce((sum, e) => sum + e.amount, 0);
    if (amount <= 0) throw new ApiError(409, 'Payout ke liye koi amount available nahi');
    const { accountName, accountNumber, ifsc } = owner.bank;
    await Payout.create(
      [{ _id: payoutId, ownerId: owner._id, amount, count: claimed.length, bank: { accountName, accountNumber, ifsc } }],
      { session },
    );
  });
}
