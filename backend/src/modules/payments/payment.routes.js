import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { balanceOf, WalletTxn } from '../wallet/wallet.js';
import { assertCaptured, isMock, validSignature } from './gateway.js';
import { Payment } from './payment.model.js';
import { settlePayment, startPayment } from './payment.service.js';

export const checkout = (p) => ({
  paymentId: p._id,
  gateway: p.gateway,
  orderId: p.orderId,
  amount: p.amount,
  currency: 'INR',
  keyId: p.gateway === 'razorpay' ? env.RAZORPAY_KEY_ID : undefined,
  status: p.status,
  note: p.note,
});

export const walletRouter = Router();
walletRouter.use(requireRole('user'));

walletRouter.get('/', async (req, res) => {
  const transactions = await WalletTxn.find({ userId: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(100).select('-key');
  res.json({ success: true, data: { balance: await balanceOf(req.user._id), transactions } });
});

walletRouter.post('/topup', async (req, res) => {
  const { amount } = z.object({ amount: z.number().int().min(100).max(10_000_000) }).parse(req.body);
  const payment = await startPayment({ userId: req.user._id, purpose: 'topup', amount });
  res.status(201).json({ success: true, data: checkout(payment) });
});

export const userPaymentRouter = Router();
userPaymentRouter.use(requireRole('user'));
userPaymentRouter.param('id', validateId);

const find = async (req) => {
  const payment = await Payment.findOne({ _id: req.params.id, userId: req.user._id });
  if (!payment) throw new ApiError(404, 'Payment not found');
  return payment;
};

// Razorpay checkout ke baad app ye teen values bhejta hai
userPaymentRouter.post('/:id/verify', async (req, res) => {
  const body = z.object({ razorpayPaymentId: z.string().min(5).max(60), signature: z.string().min(10).max(200) }).parse(req.body);
  const payment = await find(req);
  const ok =
    payment.gateway === 'razorpay' &&
    validSignature(`${payment.orderId}|${body.razorpayPaymentId}`, body.signature, env.RAZORPAY_KEY_SECRET);
  if (!ok) throw new ApiError(400, 'Payment verification failed');
  if (payment.status === 'created') await assertCaptured(body.razorpayPaymentId, payment);
  res.json({ success: true, data: checkout(await settlePayment(payment._id, body.razorpayPaymentId)) });
});

userPaymentRouter.post('/:id/mock-complete', async (req, res) => {
  const payment = await find(req);
  if (!isMock() || payment.gateway !== 'mock') throw new ApiError(404, 'Not found');
  res.json({ success: true, data: checkout(await settlePayment(payment._id, `pay_mock_${payment._id}`)) });
});

export const webhookRouter = Router();
webhookRouter.post('/', async (req, res) => {
  if (!validSignature(req.rawBody ?? '', req.headers['x-razorpay-signature'], env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new ApiError(400, 'Invalid signature');
  }
  const entity = req.body.event === 'payment.captured' && req.body.payload?.payment?.entity;
  if (entity) {
    const payment = await Payment.findOne({ orderId: String(entity.order_id) });
    if (payment && payment.amount === entity.amount) await settlePayment(payment._id, String(entity.id));
  }
  res.json({ success: true });
});
