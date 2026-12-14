import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { Car } from '../src/modules/cars/car.model.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { endOf, quote } from '../src/modules/pricing/pricing.js';
import { User } from '../src/modules/users/user.model.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const call = (token, method, url, body) => request(app)[method](`/api/v1${url}`).set(auth(token)).send(body);
const here = { lat: 18.52, lng: 73.85 };
const north = (km) => [here.lng, here.lat + km / 111.2];
const day = (n) => new Date(Date.now() + n * 86_400_000);

let admin;
let owner;
let user;
let near;
let far;
let ownerDoc;

const search = async (extra = {}) => {
  const query = new URLSearchParams({ ...here, ...extra }).toString();
  const res = await call(user, 'get', `/user/cars?${query}`).expect(200);
  return res.body.data;
};
const ids = async (extra) => (await search(extra)).items.map((c) => String(c.id));

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test3?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  const o = await User.create({ phone: '9000000020', roles: ['owner'], ownerApproval: 'approved' });
  const u = await User.create({ phone: '9000000021', roles: ['user'] });
  owner = (await issueTokens(o._id, 'user')).accessToken;
  user = (await issueTokens(u._id, 'user')).accessToken;
  ownerDoc = await KycDocument.create({ userId: o._id, type: 'id_proof', fileName: 'x', mime: 'image/png', status: 'approved' });
  const brand = await Brand.create({ name: 'B' });
  const model = await CarModel.create({ brandId: brand._id, name: 'M', category: 'suv', seats: 5, fuel: 'petrol', transmission: 'manual' });
  const make = (regNo, km, extra = {}) =>
    Car.create({
      ownerId: o._id, modelId: model._id, regNo, year: 2022, status: 'approved',
      location: { type: 'Point', coordinates: north(km) },
      plans: { daily: { price: 200000, kmLimit: 200 }, monthly: { price: 3500000, kmLimit: 3000 } },
      deposit: 500000,
      documents: [{ type: 'insurance', fileName: 'x', mime: 'image/png', expiry: day(30) }],
      ...extra,
    });
  near = await make('NEAR1', 3);
  far = await make('FAR1', 25);
  await make('DRAFT1', 1, { status: 'draft' });
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('pricing', () => {
  it('clamps month end and splits yearly into months without losing paise', () => {
    const start = new Date('2027-01-31T10:00:00+05:30');
    expect(endOf('monthly', 1, start).toISOString()).toBe(new Date('2027-02-28T10:00:00+05:30').toISOString());
    const q = quote({ plans: { yearly: { price: 1000001, kmLimit: 1, minUnits: 1 } }, deposit: 100, extraKmRate: 0 }, { plan: 'yearly', qty: 1, start });
    expect(q.installments).toHaveLength(12);
    expect(q.installments.reduce((s, i) => s + i.amount, 0)).toBe(1000001);
    expect(q.payableNow).toBe(q.installments[0].amount + 100);
  });
});

describe('radius search', () => {
  it('shows only approved cars inside radius, nearest first', async () => {
    const data = await search();
    expect(data.radiusKm).toBe(10);
    expect(data.items.map((c) => String(c.id))).toEqual([near.id]);
    expect(JSON.stringify(data)).not.toContain('NEAR1');
    expect(await ids({ radiusKm: 40 })).toEqual([near.id, far.id]);
  });

  it('admin max and zone override are enforced', async () => {
    await call(admin, 'put', '/admin/radius', { defaultRadiusKm: 5, maxRadiusKm: 2 }).expect(400);
    await call(admin, 'put', '/admin/radius', { defaultRadiusKm: 5, maxRadiusKm: 20 }).expect(200);
    expect((await search({ radiusKm: 400 })).radiusKm).toBe(20);
    const box = (name, size, radius) => ({
      name,
      points: [[-size, -size], [-size, size], [size, size], [size, -size]].map(([y, x]) => ({ lat: here.lat + y, lng: here.lng + x })),
      defaultRadiusKm: radius,
      maxRadiusKm: radius,
    });
    await call(admin, 'post', '/admin/radius/zones', { ...box('Line', 0.3, 30), points: [here, here] }).expect(400);
    await call(admin, 'post', '/admin/radius/zones', box('Region', 1, 50)).expect(201);
    const zone = await call(admin, 'post', '/admin/radius/zones', box('Pune', 0.3, 30)).expect(201);
    await call(admin, 'put', `/admin/radius/zones/${zone.body.data._id}`, box('Pune', 0.25, 30)).expect(200);
    const data = await search();
    expect(data.zone).toBe('Pune'); // chhota zone jeetta hai
    expect(data.total).toBe(2);
    const preview = await call(admin, 'get', `/admin/radius/preview?lat=${here.lat}&lng=${here.lng}&radiusKm=10`).expect(200);
    expect(preview.body.data).toHaveLength(1);
  });

  it('serves only inside zones when the admin turns it on', async () => {
    const radius = { defaultRadiusKm: 5, maxRadiusKm: 20 };
    await call(admin, 'put', '/admin/radius', { ...radius, serviceOnlyInZones: true }).expect(200);
    expect((await search()).serviceable).toBe(true);
    const outside = await search({ lat: here.lat + 5 });
    expect(outside).toMatchObject({ serviceable: false, total: 0, zone: null });
    await call(admin, 'put', '/admin/radius', { ...radius, serviceOnlyInZones: false }).expect(200);
    expect((await search({ lat: here.lat + 5 })).serviceable).toBe(true);
  });

  it('keeps cars hidden until the owner account is approved', async () => {
    const url = `/admin/users/${ownerDoc.userId}/owner-approval`;
    await call(admin, 'patch', url, { status: 'rejected' }).expect(400);
    await call(admin, 'patch', url, { status: 'rejected', reason: 'Fake address' }).expect(200);
    expect((await search()).total).toBe(0);
    await call(admin, 'patch', url, { status: 'approved' }).expect(200);
    expect((await search()).total).toBe(2);
  });

  it('hides booked, blocked, expired-document and unverified-owner cars', async () => {
    const slot = { plan: 'daily', qty: 2, start: day(2).toISOString() };
    const quoteFor = (car, extra = {}) => call(user, 'post', `/user/cars/${car.id}/quote`, { ...slot, ...here, ...extra });
    const q = (await quoteFor(near).expect(200)).body.data;
    expect([q.rent, q.payableNow]).toEqual([400000, 900000]);
    await quoteFor(near, { lat: 28.6, lng: 77.2 }).expect(400);

    const booking = await Booking.create({ carId: near._id, start: day(1), end: day(3), status: 'confirmed' });
    expect(await ids(slot)).toEqual([far.id]);
    await quoteFor(near).expect(409);
    await call(owner, 'post', `/owner/cars/${near.id}/blocks`, { from: day(2), to: day(4) }).expect(409);
    await booking.updateOne({ status: 'cancelled' });
    const block = await call(owner, 'post', `/owner/cars/${near.id}/blocks`, { from: day(2), to: day(4) }).expect(201);
    expect(await ids(slot)).toEqual([far.id]);
    await call(owner, 'delete', `/owner/cars/${near.id}/blocks/${block.body.data._id}`).expect(200);
    expect(await ids(slot)).toHaveLength(2);

    // insurance 30 din me expire: usse aage ki booking nahi
    expect(await ids({ ...slot, start: day(29).toISOString() })).toHaveLength(0);
    await quoteFor(near, { start: day(29).toISOString() }).expect(404);

    await ownerDoc.updateOne({ status: 'rejected' });
    expect(await ids()).toHaveLength(0);
    await call(user, 'get', `/user/cars/${near.id}`).expect(404);
  });
});
