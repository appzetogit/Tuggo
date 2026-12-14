import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { Booking } from '../bookings/booking.model.js';
import { markPaid } from '../bookings/booking.service.js';
import { getSettings } from '../settings/radius.js';
import { applyTxn, balanceOf } from '../wallet/wallet.js';
import { createOrder, gatewayName } from './gateway.js';
import { Payment } from './payment.model.js';

export async function startPayment({ userId, purpose, amount, walletAmount = 0, bookingId }) {
  const orderId = await createOrder(amount, `${purpose}_${Date.now()}`);
  return Payment.create({ userId, purpose, amount, walletAmount, bookingId, gateway: gatewayName, orderId });
}

// Verify, webhook ya mock: sab yahin aate hain. Kitni bhi baar chale, paisa ek hi baar lagta hai
export async function settlePayment(id, paymentId) {
  const settings = await getSettings();
  await mongoose.connection.transaction(async (session) => {
    const payment = await Payment.findOneAndUpdate(
      { _id: id, status: 'created' },
      { status: 'paid', paymentId },
      { session, returnDocument: 'after' },
    );
    if (!payment) return;
    const { userId, amount, walletAmount, bookingId } = payment;
    const toWallet = (kind, note) => applyTxn({ userId, amount, kind, bookingId, note, key: `payment:${payment._id}` }, session);

    if (payment.purpose === 'topup') return toWallet('topup');

    const booking = await Booking.findById(bookingId).session(session);
    const payable =
      booking?.status === 'payment_pending' &&
      booking.holdExpiresAt > new Date() &&
      amount + walletAmount === booking.price.payableNow &&
      (await balanceOf(userId, session)) >= walletAmount;
    // Der se aaya ya double payment: paisa wallet me, booking nahi badalti
    if (!payable) {
      await toWallet('refund', 'Booking could not be paid. Amount added to your wallet.');
      return Payment.updateOne({ _id: id }, { note: 'Wallet me wapas' }, { session });
    }
    await applyTxn({ userId, amount: -walletAmount, kind: 'booking', bookingId, key: `booking:${bookingId}` }, session);
    markPaid(booking, settings);
    return booking.save({ session });
  });
  return Payment.findById(id);
}

// Poora paisa wallet se
export async function payBookingFromWallet(bookingId) {
  const settings = await getSettings();
  await mongoose.connection.transaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (booking.status !== 'payment_pending' || booking.holdExpiresAt < new Date()) {
      throw new ApiError(409, 'This booking is no longer available for payment');
    }
    await applyTxn(
      { userId: booking.userId, amount: -booking.price.payableNow, kind: 'booking', bookingId, key: `booking:${bookingId}` },
      session,
    );
    markPaid(booking, settings);
    await booking.save({ session });
  });
}
