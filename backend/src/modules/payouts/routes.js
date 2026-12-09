import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { permit, requireAdmin, requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { User } from '../users/user.model.js';
import { Earning, Payout } from './models.js';
import { balances, createPayout } from './payout.service.js';

const EMPTY = { available: 0, onHold: 0, processing: 0, paid: 0 };
const masked = (payout) => {
  const { bank, ...rest } = payout.toObject();
  return { ...rest, bank: { ifsc: bank.ifsc, accountLast4: bank.accountNumber.slice(-4) } };
};

export const ownerEarningsRouter = Router();
ownerEarningsRouter.use(requireRole('owner'));
ownerEarningsRouter.get('/', async (req, res) => {
  const [[summary], entries, payouts] = await Promise.all([
    balances(req.user._id),
    Earning.find({ ownerId: req.user._id }).sort({ createdAt: -1 }).limit(100),
    Payout.find({ ownerId: req.user._id }).sort({ createdAt: -1 }).limit(50),
  ]);
  const { available, onHold, processing, paid } = summary ?? EMPTY;
  res.json({ success: true, data: { summary: { available, onHold, processing, paid }, entries, payouts: payouts.map(masked) } });
});

export const payoutRouter = Router();
payoutRouter.use(requireAdmin, permit('payouts'));
payoutRouter.param('id', validateId);
payoutRouter.param('ownerId', validateId);

payoutRouter.get('/', async (_req, res) => {
  const [rows, payouts, [totals]] = await Promise.all([
    balances(),
    // Admin ko transfer ke liye pura account number chahiye
    Payout.find().sort({ createdAt: -1 }).limit(100).populate({ path: 'ownerId', model: User, select: 'name phone' }),
    Earning.aggregate([{ $group: { _id: null, commission: { $sum: '$commission' }, gross: { $sum: '$gross' } } }]),
  ]);
  const owners = await User.find({ _id: { $in: rows.map((r) => r.ownerId) } });
  res.json({
    success: true,
    data: {
      commissionEarned: totals?.commission ?? 0,
      gross: totals?.gross ?? 0,
      owners: rows.map((row) => {
        const owner = owners.find((o) => String(o._id) === row.ownerId);
        return { ...row, name: owner?.name, phone: owner?.phone, hasBank: Boolean(owner?.bank?.accountNumber) };
      }),
      payouts,
    },
  });
});

payoutRouter.post('/owners/:ownerId', async (req, res) => {
  await createPayout(req.params.ownerId);
  await audit(req, 'payout.create', 'User', req.params.ownerId);
  res.status(201).json({ success: true });
});

payoutRouter.post('/:id/paid', async (req, res) => {
  const { utr } = z.object({ utr: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8,30}$/, 'UTR 8-30 letters/numbers') }).parse(req.body);
  const payout = await Payout.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { status: 'paid', utr, paidAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!payout) throw new ApiError(409, 'Payout pending nahi hai');
  await audit(req, 'payout.paid', 'Payout', payout._id, { utr, amount: payout.amount });
  res.json({ success: true });
});

payoutRouter.post('/:id/cancel', async (req, res) => {
  await mongoose.connection.transaction(async (session) => {
    const payout = await Payout.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status: 'cancelled' }, { session });
    if (!payout) throw new ApiError(409, 'Payout pending nahi hai');
    await Earning.updateMany({ payoutId: payout._id }, { payoutId: null }, { session });
  });
  await audit(req, 'payout.cancel', 'Payout', req.params.id);
  res.json({ success: true });
});
