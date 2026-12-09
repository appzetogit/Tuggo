import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit } from '../audit/audit.js';
import { Payment } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';
import { applyTxn, balanceOf, Wallet, WalletTxn } from './wallet.js';

export const financeRouter = Router();
financeRouter.use(requireAdmin, permit('payments'));

const paging = z.object({ phone: z.string().regex(/^\d{10}$/).optional(), page: z.coerce.number().int().min(1).default(1) });

for (const [path, Model] of [['transactions', WalletTxn], ['payments', Payment]]) {
  financeRouter.get(`/${path}`, async (req, res) => {
    const { phone, page } = paging.parse(req.query);
    const user = phone && (await User.findOne({ phone }));
    const filter = phone ? { userId: user?._id ?? null } : {};
    const [items, total, balance] = await Promise.all([
      Model.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 15).limit(15)
        .populate({ path: 'userId', model: User, select: 'name phone' }),
      Model.countDocuments(filter),
      user ? balanceOf(user._id) : null,
    ]);
    res.json({ success: true, data: { items, total, page, limit: 15, balance } });
  });
}

financeRouter.get('/summary', async (_req, res) => {
  const [wallets] = await Wallet.aggregate([{ $group: { _id: null, total: { $sum: '$balance' } } }]);
  res.json({ success: true, data: { walletLiability: wallets?.total ?? 0 } });
});

financeRouter.post('/adjust', async (req, res) => {
  const body = z
    .object({
      phone: z.string().regex(/^\d{10}$/),
      amount: z.number().int().min(-10_000_000).max(10_000_000).refine((n) => n !== 0, 'Amount 0 nahi ho sakta'),
      reason: z.string().trim().min(3, 'Reason required').max(300),
      requestId: z.uuid(), // double click se do baar paisa na jaye
    })
    .parse(req.body);
  const user = await User.findOne({ phone: body.phone, roles: 'user' });
  if (!user) throw new ApiError(404, 'Is number ka user nahi mila');
  await mongoose.connection.transaction(async (session) => {
    await applyTxn(
      { userId: user._id, amount: body.amount, kind: 'adjustment', note: body.reason, key: `adjust:${body.requestId}` },
      session,
    );
  });
  await audit(req, 'wallet.adjust', 'User', user._id, { amount: body.amount, reason: body.reason, requestId: body.requestId });
  res.json({ success: true, data: { balance: await balanceOf(user._id) } });
});
