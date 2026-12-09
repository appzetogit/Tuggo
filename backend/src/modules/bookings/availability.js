import mongoose from 'mongoose';
import { Car } from '../cars/car.model.js';
import { Booking, CarBlock, SLOT_HOLDING } from './booking.model.js';

// Do bookings ke beech buffer rehta hai; owner block par buffer nahi lagta
export async function busyCarIds({ start, end, bufferMinutes, carId, session = null }) {
  const buffer = bufferMinutes * 60_000;
  const only = carId ? { carId } : {};
  const now = new Date();
  const overlapping = { start: { $lt: new Date(end.getTime() + buffer) }, end: { $gt: new Date(start.getTime() - buffer) } };
  // Der se lautne wali car: jab tak wapas na aaye, turant wali booking nahi
  const overdue = start.getTime() < now.getTime() + buffer ? [{ status: 'ongoing', end: { $lt: now } }] : [];

  const booked = await Booking.distinct('carId', {
    ...only,
    status: { $in: SLOT_HOLDING },
    $or: [overlapping, ...overdue],
    // Time nikal chuke holds ko cron se pehle bhi ignore karte hain
    $nor: [
      { status: 'payment_pending', holdExpiresAt: { $lt: now } },
      { status: 'requested', respondBy: { $lt: now } },
    ],
  }).session(session);
  const blocked = await CarBlock.distinct('carId', { ...only, from: { $lt: end }, to: { $gt: start } }).session(session);
  return [...booked, ...blocked];
}

// Ek car par do likhne wale ek saath nahi: car document update karne se
// parallel transactions takrate hain aur haarne wala dobara chalta hai
export const withCarLock = (carId, work) =>
  mongoose.connection.transaction(async (session) => {
    await Car.updateOne({ _id: carId }, { $inc: { lockSeq: 1 } }, { session, timestamps: false });
    return work(session);
  });
