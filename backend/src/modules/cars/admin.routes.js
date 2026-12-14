import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { KycDocument, kycStatus } from '../kyc/kyc.model.js';
import { filePath } from '../kyc/storage.js';
import { notify } from '../notifications/notification.model.js';
import { Review, ratingSummaryFor } from '../reviews/review.model.js';
import { User } from '../users/user.model.js';
import { Car, CAR_STATUS } from './car.model.js';
import { missingItems, publicCar } from './car.rules.js';

export const adminCarRouter = Router();
adminCarRouter.use(requireAdmin, permit('cars'));
adminCarRouter.param('id', validateId);
adminCarRouter.param('fileId', validateId);

const populate = [
  { path: 'ownerId', model: User, select: 'name phone status' },
  { path: 'modelId', model: CarModel, populate: { path: 'brandId', model: Brand } },
];

const view = (car) => {
  const { ownerId: owner, modelId: model, lockSeq, ...rest } = publicCar(car);
  return {
    ...rest,
    owner: owner && { id: owner._id, name: owner.name, phone: owner.phone, status: owner.status },
    model: model && {
      name: model.name,
      brand: model.brandId?.name,
      category: model.category,
      fuel: model.fuel,
      transmission: model.transmission,
      seats: model.seats,
    },
  };
};

const find = async (id) => {
  const car = await Car.findById(id);
  if (!car) throw new ApiError(404, 'Car not found');
  return car;
};

adminCarRouter.get('/', async (req, res) => {
  const query = z
    .object({
      status: z.enum(CAR_STATUS).optional(),
      search: z.string().trim().max(20).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .parse(req.query);
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) filter.regNo = new RegExp(query.search.replace(/[^a-z0-9]/gi, ''), 'i');
  // Approval queue me sabse purani request pehle
  const sort = query.status === 'pending_approval' ? { submittedAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };
  const [cars, total] = await Promise.all([
    Car.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit).populate(populate),
    Car.countDocuments(filter),
  ]);
  res.json({ success: true, data: { items: cars.map(view), total, page: query.page, limit: query.limit } });
});

adminCarRouter.get('/:id', async (req, res) => {
  const car = await (await find(req.params.id)).populate(populate);
  const [docs, ratings, reviews] = await Promise.all([
    KycDocument.find({ userId: car.ownerId?._id }),
    ratingSummaryFor([car._id]),
    Review.find({ carId: car._id, authorRole: 'user' })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate({ path: 'authorId', model: User, select: 'name phone' }),
  ]);
  res.json({
    success: true,
    data: {
      ...view(car),
      ownerKyc: kycStatus('owner', docs),
      rating: ratings.get(String(car._id)) ?? { average: 0, count: 0 },
      reviews: reviews.map((r) => ({
        id: r._id,
        rating: r.rating,
        comment: r.comment,
        tags: r.tags ?? [],
        status: r.status,
        reply: r.reply?.text ? r.reply : null,
        authorName: r.authorId?.name || r.authorId?.phone || 'User',
        createdAt: r.createdAt,
      })),
    },
  });
});

adminCarRouter.get('/:id/files/:fileId', async (req, res) => {
  const car = await find(req.params.id);
  const file = car.photos.id(req.params.fileId) ?? car.documents.id(req.params.fileId);
  if (!file) throw new ApiError(404, 'File not found');
  res.type(file.mime).set('Cache-Control', 'no-store');
  res.sendFile(filePath(file.fileName, 'cars'), { dotfiles: 'allow' });
});

adminCarRouter.post('/:id/review', async (req, res) => {
  const body = z
    .object({
      decision: z.enum(['approve', 'reject']),
      revision: z.number().int(),
      reason: z.string().trim().max(300).optional(),
    })
    .refine((b) => b.decision === 'approve' || b.reason, { path: ['reason'], message: 'Reason required' })
    .parse(req.body);
  const car = await find(req.params.id);
  if (car.status !== 'pending_approval' || car.revision !== body.revision) {
    throw new ApiError(409, 'The car changed or was already reviewed. Please reload.');
  }

  if (body.decision === 'approve') {
    const owner = await User.findById(car.ownerId);
    const docs = await KycDocument.find({ userId: car.ownerId });
    if (owner?.status !== 'active') throw new ApiError(400, 'Owner account is not active');
    if (kycStatus('owner', docs) !== 'approved') throw new ApiError(400, 'Approve the owner\'s KYC first');
    if (owner.ownerApproval !== 'approved') throw new ApiError(400, 'Approve the owner account first');
    const missing = missingItems(car);
    if (missing.length) throw new ApiError(400, `Cannot approve: ${missing.join(', ')}`);
    car.set({ status: car.resumePaused ? 'paused' : 'approved', reason: undefined, resumePaused: false });
  } else {
    car.set({ status: 'rejected', reason: body.reason });
  }
  await car.save();
  await notify([{
    userId: car.ownerId,
    audience: 'owner',
    carId: car._id,
    title: `Car ${car.regNo} ${body.decision === 'approve' ? 'approved' : 'rejected'}`,
    body: car.reason,
  }]);
  await audit(req, `car.${body.decision}`, 'Car', car._id, { reason: body.reason, revision: body.revision });
  res.json({ success: true, data: publicCar(car) });
});

adminCarRouter.post('/:id/suspend', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(1, 'Reason required').max(300) }).parse(req.body);
  const car = await find(req.params.id);
  if (!['approved', 'paused', 'pending_approval'].includes(car.status)) {
    throw new ApiError(409, 'This car cannot be suspended');
  }
  car.set({ suspendedFrom: car.status, status: 'suspended', reason });
  await car.save();
  await notify([{ userId: car.ownerId, audience: 'owner', carId: car._id, title: `Car ${car.regNo} suspended`, body: reason }]);
  await audit(req, 'car.suspend', 'Car', car._id, { reason });
  res.json({ success: true, data: publicCar(car) });
});

adminCarRouter.post('/:id/activate', async (req, res) => {
  const car = await find(req.params.id);
  if (car.status !== 'suspended') throw new ApiError(409, 'Car is not suspended');
  car.set({ status: car.suspendedFrom, suspendedFrom: undefined, reason: undefined });
  await car.save();
  await audit(req, 'car.activate', 'Car', car._id);
  res.json({ success: true, data: publicCar(car) });
});
