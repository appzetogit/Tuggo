import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin, requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Brand, CarModel, CATEGORIES, FUELS, TRANSMISSIONS } from './catalog.models.js';

const name = z.string().trim().min(1).max(60);
const brandBody = z.object({ name, isActive: z.boolean().optional() });
const modelBody = z.object({
  brandId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a brand'),
  name,
  category: z.enum(CATEGORIES),
  seats: z.coerce.number().int().min(2).max(14),
  fuel: z.enum(FUELS),
  transmission: z.enum(TRANSMISSIONS),
  isActive: z.boolean().optional(),
});

const list = async (activeOnly) => {
  const brands = await Brand.find(activeOnly ? { isActive: true } : {}).sort({ name: 1 });
  const filter = activeOnly ? { isActive: true, brandId: { $in: brands.map((b) => b._id) } } : {};
  return { brands, models: await CarModel.find(filter).sort({ name: 1 }) };
};

export const ownerCatalogRouter = Router();
ownerCatalogRouter.get('/', requireRole('owner'), async (_req, res) => {
  res.json({ success: true, data: await list(true) });
});

export const adminCatalogRouter = Router();
adminCatalogRouter.use(requireAdmin, permit('catalog'));
adminCatalogRouter.param('id', validateId);

adminCatalogRouter.get('/', async (_req, res) => {
  res.json({ success: true, data: await list(false) });
});

// Delete nahi hota, sirf deactivate, taaki purani cars ka model na toote
for (const [path, Model, schema] of [
  ['brands', Brand, brandBody],
  ['models', CarModel, modelBody],
]) {
  const checkBrand = async (brandId) => {
    if (brandId && !(await Brand.exists({ _id: brandId }))) throw new ApiError(400, 'Brand not found');
  };

  adminCatalogRouter.post(`/${path}`, async (req, res) => {
    const body = schema.parse(req.body);
    await checkBrand(body.brandId);
    const doc = await Model.create(body);
    await audit(req, `catalog.${path}.create`, Model.modelName, doc._id);
    res.status(201).json({ success: true, data: doc });
  });

  adminCatalogRouter.patch(`/${path}/:id`, async (req, res) => {
    const body = schema.partial().parse(req.body);
    await checkBrand(body.brandId);
    const doc = await Model.findByIdAndUpdate(req.params.id, body, { returnDocument: 'after' });
    if (!doc) throw new ApiError(404, 'Not found');
    await audit(req, `catalog.${path}.update`, Model.modelName, doc._id, body);
    res.json({ success: true, data: doc });
  });
}
