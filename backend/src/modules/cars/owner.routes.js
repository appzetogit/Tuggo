import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { CarModel } from '../catalog/catalog.models.js';
import { filePath, removeFile, saveFile, uploadSingle } from '../kyc/storage.js';
import { Car, DOC_TYPES, MAX_PHOTOS, PLAN_TYPES } from './car.model.js';
import { markForReview, missingItems, publicCar } from './car.rules.js';

const paise = z.number().int().min(0).max(1_000_000_000);
const planSchema = z.object({
  price: paise.min(100),
  kmLimit: z.number().int().min(1),
  minUnits: z.number().int().min(1).max(100).default(1),
});

// Reg. number aur model: badalne par re-approval
const identity = z.object({
  modelId: z.string().regex(/^[a-f\d]{24}$/i, 'Select a model'),
  regNo: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{6,11}$/, 'Invalid registration number')),
  year: z.number().int().min(2005).max(new Date().getFullYear() + 1),
});
const details = z.object({
  color: z.string().trim().max(30),
  address: z.string().trim().max(200),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  plans: z.strictObject(Object.fromEntries(PLAN_TYPES.map((t) => [t, planSchema.nullable().optional()]))),
  deposit: paise,
  extraKmRate: paise,
  instantBooking: z.boolean(),
});

async function checkModel(modelId) {
  if (modelId && !(await CarModel.exists({ _id: modelId, isActive: true }))) {
    throw new ApiError(400, 'Car model is not available');
  }
}

function applyChanges(car, { location, plans, ...rest }) {
  car.set(rest);
  if (location) car.location = { type: 'Point', coordinates: [location.lng, location.lat] };
  // null bhejne se plan band ho jata hai
  for (const [type, value] of Object.entries(plans ?? {})) car.set(`plans.${type}`, value ?? undefined);
}

const send = (res, car, status = 200) => res.status(status).json({ success: true, data: publicCar(car) });

function assertEditable(car) {
  if (car.status === 'suspended') throw new ApiError(409, 'Car is suspended. Please contact support.');
  if (car.status === 'pending_approval') throw new ApiError(409, 'Approval is pending, so changes are not allowed now');
}

export const ownerCarRouter = Router();
ownerCarRouter.use(requireRole('owner'));
ownerCarRouter.param('id', validateId);
ownerCarRouter.param('fileId', validateId);

const findOwn = async (req) => {
  const car = await Car.findOne({ _id: req.params.id, ownerId: req.user._id });
  if (!car) throw new ApiError(404, 'Car not found');
  return car;
};

ownerCarRouter.get('/', async (req, res) => {
  const cars = await Car.find({ ownerId: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, data: cars.map(publicCar) });
});

ownerCarRouter.get('/:id', async (req, res) => send(res, await findOwn(req)));

// Apni car ke photos aur documents (dono ek hi route se)
ownerCarRouter.get('/:id/files/:fileId', async (req, res) => {
  const car = await findOwn(req);
  const file = car.photos.id(req.params.fileId) ?? car.documents.id(req.params.fileId);
  if (!file) throw new ApiError(404, 'File not found');
  res.type(file.mime).set('Cache-Control', 'no-store');
  res.sendFile(filePath(file.fileName, 'cars'), { dotfiles: 'allow' });
});

ownerCarRouter.post('/', async (req, res) => {
  const body = identity.extend(details.partial().shape).parse(req.body);
  await checkModel(body.modelId);
  const car = new Car({ ownerId: req.user._id });
  applyChanges(car, body);
  await car.save();
  send(res, car, 201);
});

ownerCarRouter.patch('/:id', async (req, res) => {
  const body = identity.partial().extend(details.partial().shape).parse(req.body);
  const car = await findOwn(req);
  if (car.status === 'suspended') assertEditable(car);
  const identityChanged = Object.keys(identity.shape).some(
    (key) => body[key] !== undefined && String(body[key]) !== String(car[key]),
  );
  // Price, location jaise changes pending ke alawa kabhi bhi ho sakte hain
  if (car.status === 'pending_approval') assertEditable(car);
  if (identityChanged) {
    await checkModel(body.modelId);
    markForReview(car);
  }
  applyChanges(car, body);
  if (['approved', 'paused'].includes(car.status) && missingItems(car).includes('At least one rent plan')) {
    throw new ApiError(400, 'A live car needs at least one plan');
  }
  await car.save();
  send(res, car);
});

async function addFile(req, res, kind, extra = {}) {
  const car = await findOwn(req);
  assertEditable(car);
  if (kind === 'photos' && car.photos.length >= MAX_PHOTOS) throw new ApiError(400, `Max ${MAX_PHOTOS} photos`);
  if (kind === 'photos' && req.file?.buffer.subarray(0, 4).toString() === '%PDF') {
    throw new ApiError(400, 'Photo must be JPG or PNG');
  }
  const saved = await saveFile(req.file, 'cars');
  const replaced = kind === 'documents' ? car.documents.filter((d) => d.type === extra.type) : [];
  for (const doc of replaced) car.documents.pull(doc._id);
  car[kind].push({ ...saved, ...extra });
  markForReview(car);
  try {
    await car.save();
  } catch (err) {
    await removeFile(saved.fileName, 'cars');
    throw err;
  }
  for (const doc of replaced) await removeFile(doc.fileName, 'cars');
  send(res, car, 201);
}

ownerCarRouter.post('/:id/photos', uploadSingle, (req, res) => addFile(req, res, 'photos'));

ownerCarRouter.post('/:id/documents', uploadSingle, (req, res) => {
  const body = z
    .object({ type: z.enum(DOC_TYPES), expiry: z.coerce.date().min(new Date(), 'Document has expired').optional() })
    .refine((b) => b.type === 'rc' || b.expiry, { path: ['expiry'], message: 'Expiry date required' })
    .parse(req.body ?? {});
  return addFile(req, res, 'documents', body);
});

ownerCarRouter.delete('/:id/photos/:fileId', async (req, res) => {
  const car = await findOwn(req);
  assertEditable(car);
  const photo = car.photos.id(req.params.fileId);
  if (!photo) throw new ApiError(404, 'Photo not found');
  car.photos.pull(photo._id);
  markForReview(car);
  await car.save();
  await removeFile(photo.fileName, 'cars');
  send(res, car);
});

ownerCarRouter.post('/:id/submit', async (req, res) => {
  const car = await findOwn(req);
  if (!['draft', 'rejected'].includes(car.status)) throw new ApiError(409, 'This car cannot be submitted');
  const missing = missingItems(car);
  if (missing.length) throw new ApiError(400, 'Car details are incomplete', missing);
  car.set({ status: 'pending_approval', reason: undefined, revision: car.revision + 1, submittedAt: new Date() });
  await car.save();
  send(res, car);
});

for (const [action, from, to] of [
  ['pause', 'approved', 'paused'],
  ['resume', 'paused', 'approved'],
]) {
  ownerCarRouter.post(`/:id/${action}`, async (req, res) => {
    const car = await findOwn(req);
    if (car.status !== from) throw new ApiError(409, `Car is not in ${from} state`);
    car.status = to;
    await car.save();
    send(res, car);
  });
}
