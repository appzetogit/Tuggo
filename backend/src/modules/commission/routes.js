import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Brand, CarModel, CATEGORIES } from '../catalog/catalog.models.js';
import { getSettings } from '../settings/radius.js';
import { CommissionRule, commissionFor } from './commission.js';

const percent = z.number().min(0).max(100);

export const commissionRouter = Router();
commissionRouter.use(requireAdmin, permit('commission'));
commissionRouter.param('id', validateId);

commissionRouter.get('/', async (_req, res) => {
  const settings = await getSettings();
  const [rules, models] = await Promise.all([
    CommissionRule.find(),
    CarModel.find().sort({ name: 1 }).populate({ path: 'brandId', model: Brand }),
  ]);
  const effective = await Promise.all(
    models.map(async (m) => ({
      id: m._id,
      name: `${m.brandId?.name} ${m.name} (${m.fuel}, ${m.transmission})`,
      category: m.category,
      ...(await commissionFor(m, settings)),
    })),
  );
  res.json({ success: true, data: { defaultPercent: settings.defaultCommissionPercent, categories: CATEGORIES, rules, models: effective } });
});

commissionRouter.put('/default', async (req, res) => {
  const body = z.object({ percent }).parse(req.body);
  const settings = await getSettings();
  const before = settings.defaultCommissionPercent;
  settings.defaultCommissionPercent = body.percent;
  await settings.save();
  await audit(req, 'commission.default', 'Settings', settings._id, { before, after: body.percent });
  res.json({ success: true });
});

commissionRouter.put('/rules', async (req, res) => {
  const body = z.object({ scope: z.enum(['category', 'model']), key: z.string(), percent }).parse(req.body);
  const known =
    body.scope === 'category'
      ? CATEGORIES.includes(body.key)
      : isValidObjectId(body.key) && (await CarModel.exists({ _id: body.key }));
  if (!known) throw new ApiError(400, 'Model ya category nahi mili');
  const rule = await CommissionRule.findOneAndUpdate(
    { scope: body.scope, key: body.key },
    { percent: body.percent },
    { upsert: true, returnDocument: 'after' },
  );
  await audit(req, 'commission.rule.set', 'CommissionRule', rule._id, body);
  res.json({ success: true, data: rule });
});

commissionRouter.delete('/rules/:id', async (req, res) => {
  const rule = await CommissionRule.findByIdAndDelete(req.params.id);
  if (!rule) throw new ApiError(404, 'Rule not found');
  await audit(req, 'commission.rule.delete', 'CommissionRule', rule._id, { scope: rule.scope, key: rule.key, percent: rule.percent });
  res.json({ success: true });
});
