import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Car } from '../cars/car.model.js';
import { visibleCarFilter, visibleOwnerStages } from '../search/visibility.js';
import { City, getSettings } from './radius.js';

const km = z.number().min(1).max(500);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const ordered = [(v) => v.defaultRadiusKm <= v.maxRadiusKm, { path: ['maxRadiusKm'], message: 'Maximum cannot be less than the default' }];

const globalBody = z.object({ defaultRadiusKm: km, maxRadiusKm: km }).refine(...ordered);
const cityBody = z
  .object({ name: z.string().trim().min(2).max(60), lat, lng, coverKm: km, defaultRadiusKm: km, maxRadiusKm: km })
  .refine(...ordered);

export const radiusRouter = Router();
radiusRouter.use(requireAdmin, permit('radius'));
radiusRouter.param('id', validateId);

radiusRouter.get('/', async (_req, res) => {
  const [settings, cities] = await Promise.all([getSettings(), City.find().sort({ name: 1 })]);
  const { defaultRadiusKm, maxRadiusKm } = settings;
  res.json({ success: true, data: { defaultRadiusKm, maxRadiusKm, cities } });
});

radiusRouter.put('/', async (req, res) => {
  const body = globalBody.parse(req.body);
  const settings = await getSettings();
  settings.set(body);
  await settings.save();
  await audit(req, 'settings.radius', 'Settings', settings._id, body);
  res.json({ success: true, data: body });
});

radiusRouter.post('/cities', async (req, res) => {
  const city = await City.create(cityBody.parse(req.body));
  await audit(req, 'settings.city.create', 'City', city._id);
  res.status(201).json({ success: true, data: city });
});

radiusRouter.delete('/cities/:id', async (req, res) => {
  const city = await City.findByIdAndDelete(req.params.id);
  if (!city) throw new ApiError(404, 'City not found');
  await audit(req, 'settings.city.delete', 'City', city._id, { name: city.name });
  res.json({ success: true });
});

// Map preview: is point se is radius me user ko kitni cars dikhengi
radiusRouter.get('/preview', async (req, res) => {
  const q = z
    .object({
      lat: z.coerce.number().pipe(lat),
      lng: z.coerce.number().pipe(lng),
      radiusKm: z.coerce.number().pipe(km),
    })
    .parse(req.query);
  const cars = await Car.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [q.lng, q.lat] },
        distanceField: 'distance',
        maxDistance: q.radiusKm * 1000,
        spherical: true,
        query: visibleCarFilter(),
      },
    },
    ...visibleOwnerStages(),
    { $limit: 200 },
  ]);
  res.json({
    success: true,
    data: cars.map((c) => ({ id: c._id, regNo: c.regNo, lat: c.location.coordinates[1], lng: c.location.coordinates[0] })),
  });
});
