import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { can } from '../admins/permissions.js';
import { Booking } from '../bookings/booking.model.js';
import { overdueFilter } from '../bookings/booking.service.js';
import { Car } from '../cars/car.model.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { KycDocument } from '../kyc/kyc.model.js';
import { Earning } from '../payouts/models.js';
import { inPolygon, Zone } from '../settings/radius.js';
import { User } from '../users/user.model.js';

const DAY = 86_400_000;
const istDay = (date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const istStart = (day) => new Date(`${day}T00:00:00+05:30`);

export const statsRouter = Router();
statsRouter.use(requireAdmin);

// Admin ko sirf un modules ke pending kaam dikhte hain jinki permission hai
const ALERT_MODULE = { carApprovals: 'cars', ownerApprovals: 'users', kycDocs: 'users', disputes: 'bookings', lateTrips: 'bookings', overdue: 'bookings', handoverIssues: 'bookings' };

const alerts = async (admin) => {
  const now = new Date();
  const [carApprovals, ownerApprovals, kycDocs, disputes, lateTrips, overdue, handoverIssues] = await Promise.all([
    Car.countDocuments({ status: 'pending_approval' }),
    User.countDocuments({ roles: 'owner', ownerApproval: 'pending' }),
    KycDocument.countDocuments({ status: 'pending' }),
    Booking.countDocuments({ status: 'disputed' }),
    Booking.countDocuments({ status: 'ongoing', end: { $lt: now } }),
    Booking.countDocuments(overdueFilter(now)),
    Booking.countDocuments({ status: 'confirmed', issue: { $ne: null } }),
  ]);
  const all = { carApprovals, ownerApprovals, kycDocs, disputes, lateTrips, overdue, handoverIssues };
  return Object.fromEntries(Object.entries(all).filter(([key]) => can(admin, ALERT_MODULE[key])));
};

statsRouter.get('/alerts', async (req, res) => res.json({ success: true, data: await alerts(req.admin) }));

const countByStatus = async (Model) => {
  const rows = await Model.aggregate([{ $group: { _id: '$status', value: { $sum: 1 } } }, { $sort: { value: -1, _id: 1 } }]);
  return rows.map((r) => ({ key: r._id, value: r.value }));
};

// Commission ke hisaab se top 5 car models
const topModels = async () => {
  const join = (Model, localField, as) => [
    { $lookup: { from: Model.collection.name, localField, foreignField: '_id', as } },
    { $unwind: `$${as}` },
  ];
  const rows = await Earning.aggregate([
    ...join(Booking, 'bookingId', 'booking'),
    ...join(Car, 'booking.carId', 'car'),
    { $group: { _id: '$car.modelId', value: { $sum: '$commission' } } },
    { $sort: { value: -1, _id: 1 } },
    { $limit: 5 },
    ...join(CarModel, '_id', 'model'),
    ...join(Brand, 'model.brandId', 'brand'),
  ]);
  // Ek hi naam ke do variant (fuel/transmission) alag rows hain
  return rows.map((r) => ({ key: `${r.brand.name} ${r.model.name} (${r.model.fuel}, ${r.model.transmission})`, value: r.value }));
};

statsRouter.get('/dashboard', permit('dashboard'), async (req, res) => {
  const today = istStart(istDay(new Date()));
  const from = new Date(today - 29 * DAY);
  const [totals, recentEarnings, recentBookings, activeCars, users, owners, pending, signups, bookingStatus, carStatus, models] = await Promise.all([
    Earning.aggregate([
      { $group: { _id: null, gross: { $sum: '$gross' }, commission: { $sum: '$commission' }, tax: { $sum: { $ifNull: ['$tax', 0] } } } },
    ]),
    Earning.find({ createdAt: { $gte: from } }).select('gross commission createdAt'),
    Booking.find({ paidAt: { $gte: from } }).select('paidAt'),
    Car.countDocuments({ status: 'approved' }),
    User.countDocuments({ roles: 'user' }),
    User.countDocuments({ roles: 'owner' }),
    alerts(req.admin),
    User.find({ createdAt: { $gte: from } }).select('createdAt'),
    countByStatus(Booking),
    countByStatus(Car),
    topModels(),
  ]);
  const days = new Map(
    Array.from({ length: 30 }, (_, i) => {
      const day = istDay(new Date(from.getTime() + i * DAY));
      return [day, { day, bookings: 0, gross: 0, commission: 0, signups: 0 }];
    }),
  );
  for (const e of recentEarnings) {
    const row = days.get(istDay(e.createdAt));
    row.gross += e.gross;
    row.commission += e.commission;
  }
  for (const u of signups) days.get(istDay(u.createdAt)).signups += 1;
  for (const b of recentBookings) days.get(istDay(b.paidAt)).bookings += 1;
  res.json({
    success: true,
    data: {
      gross: totals[0]?.gross ?? 0,
      commission: totals[0]?.commission ?? 0,
      tax: totals[0]?.tax ?? 0,
      paidBookings: await Booking.countDocuments({ paidAt: { $ne: null } }),
      activeCars,
      users,
      owners,
      pending,
      trend: [...days.values()],
      bookingStatus,
      carStatus,
      topModels: models,
    },
  });
});

const date = z.iso.date();

// Database me hi group hota hai (day, owner, model ya car); naam baad me sirf groups ke liye laate hain
const GROUP_KEY = {
  day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } },
  owner: '$ownerId',
  model: '$car.modelId',
  city: '$car._id',
};

async function buildReport({ by, from, to }) {
  const match = { createdAt: { $gte: istStart(from), $lt: new Date(istStart(to).getTime() + DAY) } };
  const withCar = [
    { $lookup: { from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking', pipeline: [{ $project: { carId: 1 } }] } },
    { $lookup: { from: Car.collection.name, localField: 'booking.carId', foreignField: '_id', as: 'car', pipeline: [{ $project: { modelId: 1 } }] } },
    { $set: { car: { $first: '$car' } } },
  ];
  const groups = await Earning.aggregate([
    { $match: match },
    ...(by === 'model' || by === 'city' ? withCar : []),
    {
      $group: {
        _id: GROUP_KEY[by],
        entries: { $sum: 1 },
        gross: { $sum: '$gross' },
        commission: { $sum: '$commission' },
        owner: { $sum: '$amount' },
        tax: { $sum: { $ifNull: ['$tax', 0] } },
      },
    },
  ]);

  const ids = groups.map((g) => g._id).filter(Boolean);
  const index = (list) => new Map(list.map((d) => [String(d._id), d]));
  let label = (key) => key;
  if (by === 'owner') {
    const owners = index(await User.find({ _id: { $in: ids } }).select('name phone'));
    label = (key) => {
      const o = owners.get(String(key));
      return o ? `${o.name || 'Owner'} (${o.phone})` : 'Unknown';
    };
  }
  if (by === 'model') {
    const models = index(await CarModel.find({ _id: { $in: ids } }).populate({ path: 'brandId', model: Brand }));
    label = (key) => {
      const m = models.get(String(key));
      return m ? `${m.brandId?.name} ${m.name}` : 'Unknown';
    };
  }
  if (by === 'zone') {
    // Zone = Radius page par bana zone jiske andar car hai
    const [zones, cars] = await Promise.all([Zone.find(), Car.find({ _id: { $in: ids } }).select('location')]);
    const carMap = index(cars);
    label = (key) => {
      const coords = carMap.get(String(key))?.location?.coordinates;
      const point = coords && { lat: coords[1], lng: coords[0] };
      return (point && zones.find((z) => inPolygon(point, z.points))?.name) || 'Other';
    };
  }

  // Ek naam ke kai groups (jaise ek city ki kai cars) ek row me
  const rows = new Map();
  for (const { _id, ...sums } of groups) {
    const key = label(_id);
    const row = rows.get(key) ?? { label: key, entries: 0, gross: 0, commission: 0, owner: 0, tax: 0 };
    for (const field of ['entries', 'gross', 'commission', 'owner', 'tax']) row[field] += sums[field];
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => (by === 'day' ? a.label.localeCompare(b.label) : b.commission - a.commission));
}

// Excel formula injection se bachav
const cell = (value) => {
  const text = String(value);
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

statsRouter.get('/report', permit('reports'), async (req, res) => {
  const query = z
    .object({ by: z.enum(['day', 'model', 'zone', 'owner']), from: date, to: date, format: z.enum(['json', 'csv']).default('json') })
    .refine((q) => q.from <= q.to, { path: ['to'], message: 'Invalid date range' })
    .parse(req.query);
  const rows = await buildReport(query);
  if (query.format === 'json') return res.json({ success: true, data: rows });
  const lines = [
    [query.by, 'entries', 'gross_inr', 'commission_inr', 'owner_inr', 'tax_inr'],
    ...rows.map((r) => [r.label, r.entries, r.gross / 100, r.commission / 100, r.owner / 100, r.tax / 100]),
  ];
  res.attachment(`tuggo-${query.by}-${query.from}-${query.to}.csv`).type('text/csv');
  res.send(lines.map((l) => l.map(cell).join(',')).join('\r\n'));
});
