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

// Har owner ka hisaab database me hi jodte hain, saari entries memory me nahi aati
export async function balances(ownerId, now = new Date()) {
  const match = ownerId ? { ownerId: new mongoose.Types.ObjectId(String(ownerId)) } : {};
  const ready = { $and: [{ $lte: ['$availableAt', now] }, { $eq: [{ $size: '$heldBy' }, 0] }] };
  const [open, inPayout] = await Promise.all([
    Earning.aggregate([
      { $match: { ...match, payoutId: null } },
      {
        $lookup: {
          from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'heldBy',
          pipeline: [{ $match: { status: { $ne: 'cancelled' }, dues: { $elemMatch: { paidAt: null } } } }, { $project: { _id: 1 } }],
        },
      },
      {
        $group: {
          _id: '$ownerId',
          available: { $sum: { $cond: [ready, '$amount', 0] } },
          onHold: { $sum: { $cond: [ready, 0, '$amount'] } },
        },
      },
    ]),
    Payout.aggregate([
      { $match: { ...match, status: { $ne: 'cancelled' } } },
      { $group: { _id: { ownerId: '$ownerId', status: '$status' }, amount: { $sum: '$amount' } } },
    ]),
  ]);
  const owners = new Map();
  const of = (id) => {
    const key = String(id);
    if (!owners.has(key)) owners.set(key, { ownerId: key, available: 0, onHold: 0, processing: 0, paid: 0 });
    return owners.get(key);
  };
  for (const row of open) Object.assign(of(row._id), { available: row.available, onHold: row.onHold });
  for (const { _id, amount } of inPayout) of(_id.ownerId)[_id.status === 'paid' ? 'paid' : 'processing'] += amount;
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
