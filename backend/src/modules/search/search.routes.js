import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { busyCarIds } from '../bookings/availability.js';
import { Car, PLAN_TYPES } from '../cars/car.model.js';
import { Brand, CarModel, CATEGORIES, FUELS, TRANSMISSIONS } from '../catalog/catalog.models.js';
import { filePath } from '../kyc/storage.js';
import { endOf, MAX_UNITS, quote } from '../pricing/pricing.js';
import { getSettings, radiusFor } from '../settings/radius.js';
import { ratingSummaryFor } from '../reviews/review.model.js';
import { listCarReviews } from '../reviews/review.routes.js';
import { findVisibleCar, visibleCarFilter, visibleOwnerStages } from './visibility.js';

const start = z.coerce.date().refine((d) => d > new Date(), 'Start time must be in the future');
const plan = z.enum(PLAN_TYPES);
const qty = z.coerce.number().int().min(1);

const searchQuery = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radiusKm: z.coerce.number().positive().optional(),
    plan: plan.optional(),
    qty: qty.optional(),
    start: start.optional(),
    category: z.enum(CATEGORIES).optional(),
    fuel: z.enum(FUELS).optional(),
    transmission: z.enum(TRANSMISSIONS).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine((q) => !q.start === !q.qty && (!q.start || q.plan), {
    path: ['start'],
    message: 'Provide plan, qty and start to check availability',
  })
  .refine((q) => !q.qty || !q.plan || q.qty <= MAX_UNITS[q.plan], { path: ['qty'], message: 'Quantity is too high' });

// Booking se pehle reg. number, documents aur exact location nahi dikhte
const card = (car, model, extra) => ({
  id: car._id,
  brand: model.brandId.name,
  model: model.name,
  category: model.category,
  fuel: model.fuel,
  transmission: model.transmission,
  seats: model.seats,
  year: car.year,
  color: car.color,
  plans: Object.fromEntries(PLAN_TYPES.filter((t) => car.plans?.[t]?.price).map((t) => [t, car.plans[t]])),
  deposit: car.deposit,
  extraKmRate: car.extraKmRate,
  instantBooking: car.instantBooking,
  photos: car.photos.map((p) => p._id),
  ...extra,
});

const modelsById = async (filter) => {
  const models = await CarModel.find(filter).populate({ path: 'brandId', model: Brand });
  return new Map(models.map((m) => [String(m._id), m]));
};

export const userCarRouter = Router();
userCarRouter.use(requireRole('user'));
userCarRouter.param('id', validateId);
userCarRouter.param('photoId', validateId);

userCarRouter.get('/', async (req, res) => {
  const q = searchQuery.parse(req.query);
  const rule = await radiusFor({ lat: q.lat, lng: q.lng }, q.radiusKm);
  const end = q.start ? endOf(q.plan, q.qty, q.start) : undefined;

  const filter = visibleCarFilter(end);
  if (q.plan) filter[`plans.${q.plan}.price`] = { $gt: 0 };
  if (q.start) {
    filter[`plans.${q.plan}.minUnits`] = { $lte: q.qty };
    filter._id = { $nin: await busyCarIds({ start: q.start, end, bufferMinutes: rule.bufferMinutes }) };
  }
  const spec = Object.fromEntries(['category', 'fuel', 'transmission'].filter((k) => q[k]).map((k) => [k, q[k]]));
  const models = await modelsById(spec);
  if (Object.keys(spec).length) filter.modelId = { $in: [...models.values()].map((m) => m._id) };

  // Zone ke bahar service band ho to koi car nahi
  if (!rule.serviceable) filter._id = { $in: [] };

  const [result] = await Car.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [q.lng, q.lat] },
        distanceField: 'distance',
        maxDistance: rule.radiusKm * 1000,
        spherical: true,
        query: filter,
      },
    },
    ...visibleOwnerStages(),
    { $facet: { items: [{ $skip: (q.page - 1) * q.limit }, { $limit: q.limit }], count: [{ $count: 'n' }] } },
  ]);

  const ratings = await ratingSummaryFor(result.items.map((c) => c._id));

  res.json({
    success: true,
    data: {
      items: result.items.map((c) =>
        card(c, models.get(String(c.modelId)), {
          distanceKm: Math.round(c.distance / 100) / 10,
          rating: ratings.get(String(c._id)) ?? { average: 0, count: 0 },
        }),
      ),
      total: result.count[0]?.n ?? 0,
      page: q.page,
      radiusKm: rule.radiusKm,
      maxRadiusKm: rule.maxRadiusKm,
      zone: rule.zone,
      serviceable: rule.serviceable,
    },
  });
});

const findVisible = async (id, validUntil) => {
  const car = await findVisibleCar(id, validUntil);
  if (!car) throw new ApiError(404, 'Car is not available');
  return car;
};

userCarRouter.get('/:id', async (req, res) => {
  const car = await findVisible(req.params.id);
  const [models, ratings] = await Promise.all([modelsById({ _id: car.modelId }), ratingSummaryFor([car._id])]);
  res.json({
    success: true,
    data: card(car, models.get(String(car.modelId)), {
      rating: ratings.get(String(car._id)) ?? { average: 0, count: 0 },
    }),
  });
});

userCarRouter.get('/:id/reviews', async (req, res) => {
  const car = await findVisible(req.params.id);
  res.json({ success: true, data: await listCarReviews(car._id, req.query) });
});

userCarRouter.get('/:id/photos/:photoId', async (req, res) => {
  const car = await findVisible(req.params.id);
  const photo = car.photos.id(req.params.photoId);
  if (!photo) throw new ApiError(404, 'Photo not found');
  res.type(photo.mime).sendFile(filePath(photo.fileName, 'cars'), { dotfiles: 'allow' });
});

// Radius yahan lat/lng se check hota hai, taaki door ki car quote na ho
userCarRouter.post('/:id/quote', async (req, res) => {
  const body = z
    .object({ plan, qty, start, lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .refine((b) => b.qty <= MAX_UNITS[b.plan], { path: ['qty'], message: 'Quantity is too high' })
    .parse(req.body);
  const end = endOf(body.plan, body.qty, body.start);
  const car = await findVisible(req.params.id, end);

  const rule = await radiusFor(body, Number.MAX_SAFE_INTEGER);
  const [near] = await Car.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [body.lng, body.lat] },
        distanceField: 'distance',
        maxDistance: rule.maxRadiusKm * 1000,
        spherical: true,
        query: { _id: car._id },
      },
    },
  ]);
  if (!rule.serviceable) throw new ApiError(400, 'Service is not available in your area');
  if (!near) throw new ApiError(400, 'This car is outside your area');

  const { bookingBufferMinutes } = await getSettings();
  const busy = await busyCarIds({ start: body.start, end, bufferMinutes: bookingBufferMinutes, carId: car._id });
  if (busy.length) throw new ApiError(409, 'The car is not available for this time');
  res.json({ success: true, data: quote(car, body) });
});
