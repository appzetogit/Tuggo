import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { audit } from '../audit/audit.js';
import { getSettings } from './radius.js';

const int = (min, max) => z.number().int().min(min).max(max);
const rules = z
  .object({
    paymentHoldMinutes: int(1, 120),
    ownerResponseMinutes: int(5, 1440),
    bookingBufferMinutes: int(0, 1440),
    taxPercent: z.number().min(0).max(50),
    freeCancelHours: int(0, 720),
    lateCancelHours: int(0, 720),
    lateCancelRefundPercent: int(0, 100),
    lateGraceMinutes: int(0, 720),
    lateFeeMultiplier: z.number().min(0).max(10),
    returnReviewHours: int(1, 168),
    payoutHoldDays: int(0, 60),
    cancellationOwnerPercent: int(0, 100),
    commissionOnCharges: z.boolean(),
  })
  .refine((r) => r.lateCancelHours <= r.freeCancelHours, {
    path: ['lateCancelHours'],
    message: 'Late cancel ghante, free cancel ghanton se zyada nahi ho sakte',
  });

const view = (s) => Object.fromEntries(Object.keys(rules.shape).map((key) => [key, s[key]]));

export const rulesRouter = Router();
rulesRouter.use(requireAdmin, permit('settings'));

rulesRouter.get('/', async (_req, res) => {
  res.json({ success: true, data: view(await getSettings()) });
});

rulesRouter.put('/', async (req, res) => {
  const body = rules.parse(req.body);
  const settings = await getSettings();
  const before = view(settings);
  settings.set(body);
  await settings.save();
  await audit(req, 'settings.rules', 'Settings', settings._id, { before, after: body });
  res.json({ success: true, data: view(settings) });
});
