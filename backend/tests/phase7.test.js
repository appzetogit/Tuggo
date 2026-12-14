import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { complete, saveBooking } from '../src/modules/bookings/booking.service.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { User } from '../src/modules/users/user.model.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const get = (token, url) => request(app).get(`/api/v1${url}`).set(auth(token));
const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

let admin;
let owner;
let other;

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test7?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  const o = await User.create({ phone: '9000000070', name: '=HYPERLINK("x")', roles: ['owner'], ownerApproval: 'approved' });
  const o2 = await User.create({ phone: '9000000071', roles: ['owner'], ownerApproval: 'approved' });
  owner = (await issueTokens(o._id, 'user')).accessToken;
  other = (await issueTokens(o2._id, 'user')).accessToken;
  const booking = await Booking.create({
    userId: new mongoose.Types.ObjectId(), ownerId: o._id, carId: new mongoose.Types.ObjectId(),
    start: new Date(), end: new Date(), status: 'returned', paidAt: new Date(),
    price: { rent: 100000, deposit: 0, payableNow: 100000 }, commission: { percent: 10 },
  });
  complete(booking, 'user');
  await saveBooking(booking);
  await saveBooking(booking);
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('reports and notifications', () => {
  it('dashboard totals and 30 day trend', async () => {
    const { data } = (await get(admin, '/admin/stats/dashboard').expect(200)).body;
    expect([data.gross, data.commission, data.paidBookings]).toEqual([100000, 10000, 1]);
    expect(data.trend).toHaveLength(30);
    expect(data.trend.at(-1)).toEqual({ day, bookings: 1, gross: 100000, commission: 10000, signups: 2 });
    expect(data.bookingStatus).toEqual([{ key: 'completed', value: 1 }]);
    expect(data.carStatus).toEqual([]);
    expect(data.topModels).toEqual([]); // is test ki booking ki car DB me nahi
    await get(owner, '/admin/stats/dashboard').expect(403);
  });

  it('report groups and CSV is formula safe', async () => {
    const rows = (await get(admin, `/admin/stats/report?by=zone&from=${day}&to=${day}`).expect(200)).body.data;
    expect(rows).toEqual([{ label: 'Other', entries: 1, gross: 100000, commission: 10000, owner: 90000, tax: 0 }]);
    const byDay = (await get(admin, `/admin/stats/report?by=day&from=${day}&to=${day}`).expect(200)).body.data;
    expect(byDay).toEqual([{ label: day, entries: 1, gross: 100000, commission: 10000, owner: 90000, tax: 0 }]);
    const byModel = (await get(admin, `/admin/stats/report?by=model&from=${day}&to=${day}`).expect(200)).body.data;
    expect(byModel.map((r) => r.label)).toEqual(['Unknown']); // is test ki car DB me nahi
    const csv = await get(admin, `/admin/stats/report?by=owner&from=${day}&to=${day}&format=csv`).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain(`"'=HYPERLINK(""x"") (9000000070)"`);
    await get(admin, `/admin/stats/report?by=day&from=2027-02-01&to=2027-01-01`).expect(400);
  });

  it('notifies once per status change and keeps them private', async () => {
    const { data } = (await get(owner, '/owner/notifications').expect(200)).body;
    expect(data.unread).toBe(1);
    expect(await Notification.countDocuments({ audience: 'user' })).toBe(1);
    const id = data.items[0]._id;
    await request(app).post(`/api/v1/owner/notifications/${id}/read`).set(auth(other)).expect(404);
    await request(app).post(`/api/v1/owner/notifications/${id}/read`).set(auth(owner)).expect(200);
    expect((await get(owner, '/owner/notifications')).body.data.unread).toBe(0);
  });
});
