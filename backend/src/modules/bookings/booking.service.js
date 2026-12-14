import { randomInt } from 'node:crypto';
import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { postEarning } from '../payouts/earnings.js';
import { applyTxn, balanceOf } from '../wallet/wallet.js';
import { Booking } from './booking.model.js';

// Installment sirf chalti/khatam trip par katti hai, cancel hui par kabhi nahi
const COLLECTABLE = ['ongoing', 'returned', 'disputed', 'completed'];

export function markPaid(booking, settings) {
  booking.paidAt = new Date();
  if (booking.instantBooking) {
    booking.startOtp = newOtp();
    move(booking, 'confirmed', 'user', 'Payment received');
  } else {
    booking.respondBy = new Date(Date.now() + settings.ownerResponseMinutes * 60_000);
    move(booking, 'requested', 'user', 'Payment received');
  }
}

// Booking ka status aur uska refund ek hi transaction me
export const saveBooking = (booking) =>
  mongoose.connection.transaction(async (session) => {
    await booking.save({ session });
    const common = { userId: booking.userId, bookingId: booking._id };
    await applyTxn(
      { ...common, amount: booking.cancellation?.refund ?? 0, kind: 'refund', key: `refund:${booking._id}` },
      session,
    );
    await applyTxn(
      { ...common, amount: booking.settlement?.depositRefund ?? 0, kind: 'deposit_refund', key: `deposit:${booking._id}` },
      session,
    );
    await postEarning(booking, session);
  });

// Jo due ho chuka hai wo wallet balance se kaat lo
export const collectDues = (bookingId, now = new Date()) =>
  mongoose.connection.transaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking || !COLLECTABLE.includes(booking.status)) return;
    let balance = await balanceOf(booking.userId, session);
    for (const due of booking.dues) {
      if (due.paidAt || due.dueDate > now || due.amount > balance) continue;
      await applyTxn(
        { userId: booking.userId, bookingId, amount: -due.amount, kind: 'due', key: `due:${due._id}` },
        session,
      );
      balance -= due.amount;
      due.paidAt = now;
    }
    if (booking.isModified()) await booking.save({ session });
  });

export const overdueFilter = (now = new Date()) => ({
  status: { $in: COLLECTABLE },
  dues: { $elemMatch: { paidAt: null, dueDate: { $lte: now } } },
});

const HOUR = 3_600_000;
export const newOtp = () => String(randomInt(1000, 10000));
// Return OTP itni der hi chalta hai, taaki owner baad me submit karke late fee na badha sake
export const RETURN_OTP_MINUTES = 15;
export const returnOtpValid = (booking, now = new Date()) =>
  Boolean(booking.endOtpAt) && now - booking.endOtpAt <= RETURN_OTP_MINUTES * 60_000;

// Start ke baad handover na hua ho: kiski galti hai ye admin tay karta hai
export async function reportIssue(booking, by, reason) {
  assertStatus(booking, 'confirmed');
  if (booking.start > new Date()) throw new ApiError(409, 'You can report only after the start time');
  if (booking.issue) throw new ApiError(409, 'Already reported. An admin is reviewing it.');
  booking.issue = { by, reason, at: new Date() };
  await booking.save();
}

export function move(booking, status, by, note) {
  booking.status = status;
  booking.history.push({ status, by, at: new Date(), note });
}

export function assertStatus(booking, ...allowed) {
  if (!booking || !allowed.includes(booking.status)) {
    throw new ApiError(409, 'This action is not allowed in the booking\'s current state');
  }
}

export const paidNow = (booking) => (booking.paidAt ? booking.price.payableNow : 0);

// Deposit hamesha poora wapas; refund percent sirf rent + tax par
export function cancel(booking, by, reason, refundPercent) {
  // Aage ki kistein khatam, warna owner ka cancellation hissa hamesha hold rehta
  booking.dues = booking.dues.filter((due) => due.paidAt);
  const paid = paidNow(booking);
  const deposit = paid ? booking.price.deposit : 0;
  const refundable = paid - deposit;
  const refund = Math.round((refundable * refundPercent) / 100) + deposit;
  booking.cancellation = { by, reason, at: new Date(), refundPercent, refund, fee: paid - refund };
  move(booking, 'cancelled', by, reason);
}

export function userRefundPercent(booking, now = new Date()) {
  if (booking.status !== 'confirmed') return 100;
  const hours = (booking.start - now) / HOUR;
  const p = booking.policy;
  if (hours >= p.freeCancelHours) return 100;
  return hours >= p.lateCancelHours ? p.lateCancelRefundPercent : 0;
}

export function returnCharges(booking, odometer, at) {
  const charges = [];
  const extraKm = Math.max(0, odometer - booking.pickup.odometer - booking.price.kmLimit);
  if (extraKm && booking.price.extraKmRate) {
    charges.push({ type: 'extra_km', amount: extraKm * booking.price.extraKmRate, note: `${extraKm} km extra` });
  }
  const lateMs = at - booking.end;
  if (lateMs > booking.policy.lateGraceMinutes * 60_000) {
    const hours = Math.ceil(lateMs / HOUR);
    const amount = Math.round(hours * booking.price.lateHourRate * booking.policy.lateFeeMultiplier);
    if (amount) charges.push({ type: 'late', amount, note: `${hours} hour(s) late` });
  }
  return charges;
}

// Charges pehle deposit se katte hain; bacha hua user par due (Phase 5 me vasooli)
export function complete(booking, by, note) {
  const charges = booking.charges.reduce((sum, c) => sum + c.amount, 0);
  const deposit = paidNow(booking) ? booking.price.deposit : 0;
  const fromDeposit = Math.min(deposit, charges);
  const base = booking.price.rent + (booking.commission.onCharges ? charges : 0);
  const commission = Math.round((base * booking.commission.percent) / 100);
  booking.settlement = {
    charges,
    depositUsed: fromDeposit,
    depositRefund: deposit - fromDeposit,
    balanceDue: charges - fromDeposit,
    commission,
    ownerEarning: booking.price.rent + charges - commission,
  };
  if (charges > fromDeposit) booking.dues.push({ kind: 'balance', dueDate: new Date(), amount: charges - fromDeposit });
  move(booking, 'completed', by, note);
}

// Har minute chalne wala kaam
export async function sweep(now = new Date()) {
  const jobs = [
    [{ status: 'payment_pending', holdExpiresAt: { $lt: now } }, (b) => move(b, 'expired', 'system', 'Payment window expired')],
    [
      { status: 'requested', respondBy: { $lt: now } },
      (b) => {
        cancel(b, 'system', 'The owner did not respond in time', 100);
        b.status = 'expired';
        b.history.at(-1).status = 'expired';
      },
    ],
    [{ status: 'confirmed', end: { $lt: now }, issue: null }, (b) => {
      b.issue = { by: 'system', reason: 'Booking time ended without a handover', at: now };
    }],
    [{ status: 'returned' }, (b) => {
      if (now - (b.reviewFrom ?? b.dropoff.at) >= b.policy.returnReviewHours * HOUR) complete(b, 'system', 'Review window ended');
    }],
  ];
  for (const [filter, apply] of jobs) {
    for (const booking of await Booking.find(filter)) {
      apply(booking);
      if (!booking.isModified()) continue;
      try {
        await saveBooking(booking);
      } catch (err) {
        if (err.name !== 'VersionError') throw err; // kisi aur ne pehle badal diya
      }
    }
  }
  for (const id of await Booking.distinct('_id', overdueFilter(now))) await collectDues(id, now);
}
