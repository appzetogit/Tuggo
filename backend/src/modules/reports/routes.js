import { Router } from 'express';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { can } from '../admins/permissions.js';
import { Booking } from '../bookings/booking.model.js';
import { overdueFilter } from '../bookings/booking.service.js';
import { Car } from '../cars/car.model.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { KycDocument } from '../kyc/kyc.model.js';
import { Earning } from '../payouts/models.js';
import { City, distanceKm } from '../settings/radius.js';
import { User } from '../users/user.model.js';

const DAY = 86_400_000;
const istDay = (date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const istStart = (day) => new Date(`${day}T00:00:00+05:30`);

export const statsRouter = Router();
statsRouter.use(requireAdmin);

// Admin ko sirf un modules ke pending kaam dikhte hain jinki permission hai
const ALERT_MODULE = { carApprovals: 'cars', kycDocs: 'users', disputes: 'bookings', lateTrips: 'bookings', overdue: 'bookings', handoverIssues: 'bookings' };

const alerts = async (admin) => {
  const now = new Date();
  const [carApprovals, kycDocs, disputes, lateTrips, overdue, handoverIssues] = await Promise.all([
    Car.countDocuments({ status: 'pending_approval' }),
    KycDocument.countDocuments({ status: 'pending' }),
    Booking.countDocuments({ status: 'disputed' }),
    Booking.countDocuments({ status: 'ongoing', end: { $lt: now } }),
    Booking.countDocuments(overdueFilter(now)),
    Booking.countDocuments({ status: 'confirmed', issue: { $ne: null } }),
  ]);
  const all = { carApprovals, kycDocs, disputes, lateTrips, overdue, handoverIssues };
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
    Earning.aggregate([{ $group: { _id: null, gross: { $sum: '$gross' }, commission: { $sum: '$commission' } } }]),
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

async function buildReport({ by, from, to }) {
  const filter = { createdAt: { $gte: istStart(from), $lt: new Date(istStart(to).getTime() + DAY) } };
  const earnings = await Earning.find(filter).limit(20_001);
  if (earnings.length > 20_000) throw new ApiError(400, 'Date range chhota karein');

  const bookings = await Booking.find({ _id: { $in: earnings.map((e) => e.bookingId) } }).select('carId');
  const cars = await Car.find({ _id: { $in: bookings.map((b) => b.carId) } }).select('modelId location');
  const index = (list) => new Map(list.map((d) => [String(d._id), d]));
  const bookingMap = index(bookings);
  const carMap = index(cars);
  const carOf = (e) => carMap.get(String(bookingMap.get(String(e.bookingId))?.carId));

  let label;
  if (by === 'day') label = (e) => istDay(e.createdAt);
  if (by === 'owner') {
    const owners = index(await User.find({ _id: { $in: earnings.map((e) => e.ownerId) } }));
    label = (e) => {
      const o = owners.get(String(e.ownerId));
      return o ? `${o.name || 'Owner'} (${o.phone})` : 'Unknown';
    };
  }
  if (by === 'model') {
    const models = index(await CarModel.find().populate({ path: 'brandId', model: Brand }));
    label = (e) => {
      const m = models.get(String(carOf(e)?.modelId));
      return m ? `${m.brandId?.name} ${m.name}` : 'Unknown';
    };
  }
  if (by === 'city') {
    // City = Radius page par bani city jiski seema me car hai
    const cities = await City.find();
    label = (e) => {
      const coords = carOf(e)?.location?.coordinates;
      const point = coords && { lat: coords[1], lng: coords[0] };
      return (point && cities.find((c) => distanceKm(point, c) <= c.coverKm)?.name) || 'Other';
    };
  }

  const rows = new Map();
  for (const e of earnings) {
    const key = label(e);
    const row = rows.get(key) ?? { label: key, entries: 0, gross: 0, commission: 0, owner: 0 };
    row.entries += 1;
    row.gross += e.gross;
    row.commission += e.commission;
    row.owner += e.amount;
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
    .object({ by: z.enum(['day', 'model', 'city', 'owner']), from: date, to: date, format: z.enum(['json', 'csv']).default('json') })
    .refine((q) => q.from <= q.to, { path: ['to'], message: 'Date range galat hai' })
    .parse(req.query);
  const rows = await buildReport(query);
  if (query.format === 'json') return res.json({ success: true, data: rows });
  const lines = [
    [query.by, 'entries', 'gross_inr', 'commission_inr', 'owner_inr'],
    ...rows.map((r) => [r.label, r.entries, r.gross / 100, r.commission / 100, r.owner / 100]),
  ];
  res.attachment(`tuggo-${query.by}-${query.from}-${query.to}.csv`).type('text/csv');
  res.send(lines.map((l) => l.map(cell).join(',')).join('\r\n'));
});
