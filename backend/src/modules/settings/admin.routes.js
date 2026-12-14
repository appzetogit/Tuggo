import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Car } from '../cars/car.model.js';
import { visibleCarFilter, visibleOwnerStages } from '../search/visibility.js';
import { getSettings, Zone } from './radius.js';

const km = z.number().min(1).max(500);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const ordered = [(v) => v.defaultRadiusKm <= v.maxRadiusKm, { path: ['maxRadiusKm'], message: 'Maximum cannot be less than the default' }];

const globalBody = z
  .object({ defaultRadiusKm: km, maxRadiusKm: km, serviceOnlyInZones: z.boolean().optional() })
  .refine(...ordered);
const zoneBody = z
  .object({
    name: z.string().trim().min(2).max(60),
    points: z.array(z.object({ lat, lng })).min(3, 'A zone needs at least 3 points').max(100),
    defaultRadiusKm: km,
    maxRadiusKm: km,
  })
  .refine(...ordered);

export const radiusRouter = Router();
radiusRouter.use(requireAdmin, permit('radius'));
radiusRouter.param('id', validateId);

radiusRouter.get('/', async (_req, res) => {
  const [settings, zones] = await Promise.all([getSettings(), Zone.find().sort({ name: 1 })]);
  const { defaultRadiusKm, maxRadiusKm, serviceOnlyInZones } = settings;
  res.json({ success: true, data: { defaultRadiusKm, maxRadiusKm, serviceOnlyInZones, zones } });
});

radiusRouter.put('/', async (req, res) => {
  const body = globalBody.parse(req.body);
  const settings = await getSettings();
  settings.set(body);
  await settings.save();
  await audit(req, 'settings.radius', 'Settings', settings._id, body);
  res.json({ success: true, data: body });
});

radiusRouter.post('/zones', async (req, res) => {
  const zone = await Zone.create(zoneBody.parse(req.body));
  await audit(req, 'settings.zone.create', 'Zone', zone._id, { name: zone.name });
  res.status(201).json({ success: true, data: zone });
});

radiusRouter.put('/zones/:id', async (req, res) => {
  const zone = await Zone.findByIdAndUpdate(req.params.id, zoneBody.parse(req.body), {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!zone) throw new ApiError(404, 'Zone not found');
  await audit(req, 'settings.zone.update', 'Zone', zone._id, { name: zone.name });
  res.json({ success: true, data: zone });
});

radiusRouter.delete('/zones/:id', async (req, res) => {
  const zone = await Zone.findByIdAndDelete(req.params.id);
  if (!zone) throw new ApiError(404, 'Zone not found');
  await audit(req, 'settings.zone.delete', 'Zone', zone._id, { name: zone.name });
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
