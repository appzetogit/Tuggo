import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { sweep } from '../src/modules/bookings/booking.service.js';
import { Car } from '../src/modules/cars/car.model.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { CommissionRule } from '../src/modules/commission/commission.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { User } from '../src/modules/users/user.model.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const call = (token, method, url, body) => request(app)[method](`/api/v1${url}`).set(auth(token)).send(body);
const here = { lat: 18.52, lng: 73.85 };
const inMinutes = (m) => new Date(Date.now() + m * 60_000);
const doc = { fileName: 'x', mime: 'image/png', status: 'approved' };

let admin;
let owner;
let renters;
let car;

const book = (token, extra = {}) =>
  call(token, 'post', '/user/bookings', { carId: car.id, plan: 'daily', qty: 1, start: inMinutes(30), ...here, ...extra });

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test4?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  const o = await User.create({ phone: '9000000030', roles: ['owner'], ownerApproval: 'approved' });
  owner = (await issueTokens(o._id, 'user')).accessToken;
  await KycDocument.create({ ...doc, userId: o._id, type: 'id_proof' });
  renters = [];
  for (let i = 1; i <= 5; i++) {
    const u = await User.create({ phone: `900000003${i}`, roles: ['user'] });
    await KycDocument.create({ ...doc, userId: u._id, type: 'id_proof' });
    await KycDocument.create({ ...doc, userId: u._id, type: 'driving_licence', expiry: new Date('2035-01-01') });
    renters.push((await issueTokens(u._id, 'user')).accessToken);
  }
  const brand = await Brand.create({ name: 'B' });
  const model = await CarModel.create({ brandId: brand._id, name: 'M', category: 'suv', seats: 5, fuel: 'petrol', transmission: 'manual' });
  await CommissionRule.create({ scope: 'category', key: 'suv', percent: 12 });
  await CommissionRule.create({ scope: 'model', key: model.id, percent: 20 });
  car = await Car.create({
    ownerId: o._id, modelId: model._id, regNo: 'BOOK1', year: 2022, status: 'approved',
    location: { type: 'Point', coordinates: [here.lng, here.lat] },
    plans: { daily: { price: 200000, kmLimit: 200 } }, deposit: 500000, extraKmRate: 1000,
  });
});
beforeEach(() => Booking.deleteMany({}));
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('booking engine', () => {
  it('lets only one of five parallel requests win the slot', async () => {
    const results = await Promise.all(renters.map((t) => book(t)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await Booking.countDocuments()).toBe(1);
  });

  it('full trip: pay, accept, handover, return, dispute, resolve', async () => {
    const [user, stranger] = renters;
    const created = (await book(user).expect(201)).body.data;
    expect(created.commission).toBeUndefined();
    const u = `/user/bookings/${created.id}`;
    const o = `/owner/bookings/${created.id}`;
    await call(owner, 'get', o).expect(404); // payment se pehle owner ko nahi dikhti
    await call(stranger, 'get', u).expect(404);

    const paid = (await call(user, 'post', `${u}/pay-mock`).expect(200)).body.data;
    expect(paid.status).toBe('requested');
    expect(paid.car.regNo).toBeUndefined();
    const accepted = (await call(owner, 'post', `${o}/accept`).expect(200)).body.data;
    expect(accepted.startOtp).toBeUndefined();
    expect(accepted.commission).toMatchObject({ percent: 20, source: 'model' });

    const { startOtp } = (await call(user, 'get', u)).body.data;
    const wrong = startOtp === '1111' ? '2222' : '1111';
    await call(owner, 'post', `${o}/handover`, { otp: wrong, odometer: 1000, fuelPercent: 80 }).expect(400);
    await call(owner, 'post', `${o}/handover`, { otp: startOtp, odometer: 1000, fuelPercent: 80 }).expect(200);
    await call(user, 'post', `${u}/cancel`).expect(409);

    const { endOtp } = (await call(user, 'post', `${u}/return-otp`).expect(200)).body.data;
    const returned = await call(owner, 'post', `${o}/return`, { otp: endOtp, odometer: 1250, fuelPercent: 80 }).expect(200);
    expect(returned.body.data.charges).toMatchObject([{ type: 'extra_km', amount: 50000 }]);
    const damage = { type: 'damage', amount: 600000, note: 'Bumper' };
    await call(owner, 'post', `${o}/charges`, damage).expect(400); // photo ke bina nahi
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const uploaded = await request(app).post(`/api/v1${o}/photos`).set(auth(owner)).field('stage', 'return').attach('file', png, 'r.png').expect(200);
    const [photo] = uploaded.body.data.photos;
    await call(user, 'get', `${u}/photos/${photo.id}`).expect(200);
    await call(owner, 'get', `${o}/photos/${photo.id}`).expect(200);
    await call(user, 'get', `${u}/photos/${created.id}`).expect(404);
    await call(owner, 'post', `${o}/charges`, damage).expect(200);
    await call(user, 'post', `${u}/dispute`, { reason: 'Bumper pehle se tuta tha' }).expect(200);

    const done = await call(admin, 'post', `/admin/bookings/${created.id}/resolve`, {
      note: 'Damage hataya',
      charges: [{ type: 'extra_km', amount: 50000 }],
    }).expect(200);
    expect(done.body.data.settlement).toMatchObject({
      charges: 50000, depositRefund: 450000, balanceDue: 0, commission: 40000, ownerEarning: 210000,
    });
  });

  it('applies cancellation slabs and always returns the deposit', async () => {
    const [user] = renters;
    const cancelAt = async (minutes) => {
      const { id } = (await book(user, { start: inMinutes(minutes) }).expect(201)).body.data;
      await call(user, 'post', `/user/bookings/${id}/pay-mock`).expect(200);
      await call(owner, 'post', `/owner/bookings/${id}/accept`).expect(200);
      const res = await call(user, 'post', `/user/bookings/${id}/cancel`).expect(200);
      await Booking.deleteMany({});
      return res.body.data.cancellation.refund;
    };
    expect(await cancelAt(48 * 60)).toBe(700000);
    expect(await cancelAt(12 * 60)).toBe(600000);
    expect(await cancelAt(60)).toBe(500000);
  });

  it('expires unpaid holds and unanswered requests', async () => {
    const [a, b] = renters;
    const first = (await book(a).expect(201)).body.data;
    await book(a, { start: inMinutes(10 * 24 * 60) }).expect(409); // ek hi pending hold
    await Booking.updateOne({ _id: first.id }, { holdExpiresAt: inMinutes(-1) });
    const second = (await book(b).expect(201)).body.data; // cron se pehle bhi slot free
    await call(a, 'post', `/user/bookings/${first.id}/pay-mock`).expect(409);
    await call(b, 'post', `/user/bookings/${second.id}/pay-mock`).expect(200);
    await sweep(inMinutes(60));
    expect((await Booking.findById(first.id)).status).toBe('expired');
    const lapsed = await Booking.findById(second.id);
    expect([lapsed.status, lapsed.cancellation.refund]).toEqual(['expired', 700000]);
  });

  it('handover issue goes to admin instead of a zero refund cancel', async () => {
    const [user] = renters;
    const { id } = (await book(user).expect(201)).body.data;
    const u = `/user/bookings/${id}`;
    await call(user, 'post', `${u}/pay-mock`).expect(200);
    await call(owner, 'post', `/owner/bookings/${id}/accept`).expect(200);
    const report = { reason: 'Owner gaadi lekar nahi aaya' };
    await call(user, 'post', `${u}/report-issue`, report).expect(409); // start se pehle nahi
    await Booking.updateOne({ _id: id }, { start: inMinutes(-30) });
    await call(user, 'post', `${u}/cancel`).expect(409);
    await call(user, 'post', `${u}/report-issue`, report).expect(200);
    expect((await call(admin, 'get', '/admin/stats/alerts')).body.data.handoverIssues).toBe(1);
    const res = await call(admin, 'post', `/admin/bookings/${id}/cancel`, { reason: 'Owner ki galti', refundPercent: 100 }).expect(200);
    expect(res.body.data.cancellation.refund).toBe(700000);
  });

  it('flags a booking whose time passed without handover', async () => {
    const [user] = renters;
    const { id } = (await book(user).expect(201)).body.data;
    await call(user, 'post', `/user/bookings/${id}/pay-mock`);
    await call(owner, 'post', `/owner/bookings/${id}/accept`);
    await Booking.updateOne({ _id: id }, { start: inMinutes(-2000), end: inMinutes(-500) });
    await sweep();
    expect((await Booking.findById(id)).issue.by).toBe('system');
  });

  it('return time is when the user starts the return, and old OTPs expire', async () => {
    const [user] = renters;
    const { id } = (await book(user).expect(201)).body.data;
    const u = `/user/bookings/${id}`;
    const o = `/owner/bookings/${id}`;
    await call(user, 'post', `${u}/pay-mock`);
    await call(owner, 'post', `${o}/accept`);
    const { startOtp } = (await call(user, 'get', u)).body.data;
    await call(owner, 'post', `${o}/handover`, { otp: startOtp, odometer: 0, fuelPercent: 50 }).expect(200);
    expect((await call(user, 'get', u)).body.data.endOtp).toBeUndefined();
    const { endOtp } = (await call(user, 'post', `${u}/return-otp`)).body.data;
    const body = { otp: endOtp, odometer: 10, fuelPercent: 50 };
    await Booking.updateOne({ _id: id }, { endOtpAt: inMinutes(-16) });
    await call(owner, 'post', `${o}/return`, body).expect(409);
    const startedAt = inMinutes(-10);
    await Booking.updateOne({ _id: id }, { endOtpAt: startedAt });
    const res = await call(owner, 'post', `${o}/return`, body).expect(200);
    expect(new Date(res.body.data.dropoff.at)).toEqual(new Date(startedAt));
    // Naya charge user ki window dobara shuru karta hai
    await Booking.updateOne({ _id: id }, { 'dropoff.at': inMinutes(-23 * 60), $push: { photos: { stage: 'return', fileName: 'x.png', mime: 'image/png' } } });
    await call(owner, 'post', `${o}/charges`, { type: 'cleaning', amount: 1000, note: 'Gandi seat' }).expect(200);
    await sweep(inMinutes(2 * 60));
    expect((await Booking.findById(id)).status).toBe('returned');
  });

  it('late return adds a fee and completes after review window', async () => {
    const [user] = renters;
    const { id } = (await book(user).expect(201)).body.data;
    await call(user, 'post', `/user/bookings/${id}/pay-mock`);
    await call(owner, 'post', `/owner/bookings/${id}/accept`);
    const otp = (await call(user, 'get', `/user/bookings/${id}`)).body.data.startOtp;
    await call(owner, 'post', `/owner/bookings/${id}/handover`, { otp, odometer: 0, fuelPercent: 50 }).expect(200);
    await Booking.updateOne({ _id: id }, { end: inMinutes(-90) });
    const endOtp = (await call(user, 'post', `/user/bookings/${id}/return-otp`).expect(200)).body.data.endOtp;
    const res = await call(owner, 'post', `/owner/bookings/${id}/return`, { otp: endOtp, odometer: 10, fuelPercent: 50 }).expect(200);
    // 2 ghante x (2000/24) x 1.5
    expect(res.body.data.charges).toMatchObject([{ type: 'late', amount: 24999 }]);
    await sweep(inMinutes(25 * 60));
    expect((await Booking.findById(id)).status).toBe('completed');
  });
});
