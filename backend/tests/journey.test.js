// Poora safar sirf HTTP APIs se: signup se owner ki kamai tak (payout phase6 test me)
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { sms } from '../src/modules/auth/sms.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const here = { lat: 18.52, lng: 73.85 };
let otp;

const as = (token) => {
  const call = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return {
    get: call('get'), post: call('post'), patch: call('patch'), put: call('put'),
    upload: (url, fields) => {
      const req = request(app).post(`/api/v1${url}`).set('Authorization', `Bearer ${token}`);
      for (const [k, v] of Object.entries(fields)) req.field(k, v);
      return req.attach('file', PNG, 'f.png').expect(201);
    },
  };
};
const data = async (req, status = 200) => (await req.expect(status)).body.data;
const signup = async (phone, role) => {
  await request(app).post('/api/v1/auth/otp/request').send({ phone }).expect(200);
  return as((await data(request(app).post('/api/v1/auth/otp/verify').send({ phone, otp, role }))).accessToken);
};

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_journey?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  vi.spyOn(sms, 'sendOtp').mockImplementation(async (_p, code) => {
    otp = code;
  });
  await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('test-pass-123', 4) });
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('end to end', () => {
  it('onboard, approve, search, book, trip, earning', async () => {
    const login = await data(request(app).post('/api/v1/auth/admin/login').send({ email: 'a@test.local', password: 'test-pass-123' }));
    const admin = as(login.accessToken);
    const owner = await signup('9000000080', 'owner');
    const user = await signup('9000000081', 'user');

    const approveKyc = async (client, base, type, extra = {}) => {
      const doc = (await client.upload(`${base}/kyc`, { type, ...extra })).body.data;
      await admin.patch(`/admin/kyc/${doc.id}`, { status: 'approved' }).expect(200);
    };
    await approveKyc(owner, '/owner', 'id_proof');
    await admin.patch(`/admin/users/${(await data(owner.get('/owner/profile'))).id}/owner-approval`, { status: 'approved' }).expect(200);
    await approveKyc(user, '/user', 'id_proof');
    await approveKyc(user, '/user', 'driving_licence', { expiry: '2035-01-01' });

    const brand = await data(admin.post('/admin/catalog/brands', { name: 'Maruti' }), 201);
    const model = await data(admin.post('/admin/catalog/models', { brandId: brand._id, name: 'Swift', category: 'hatchback', seats: 5, fuel: 'petrol', transmission: 'manual' }), 201);
    await admin.put('/admin/commission/rules', { scope: 'model', key: model._id, percent: 20 }).expect(200);

    const car = await data(owner.post('/owner/cars', {
      modelId: model._id, regNo: 'MH12ZZ0001', year: 2023, location: here,
      plans: { daily: { price: 200000, kmLimit: 200 } }, deposit: 500000,
    }), 201);
    for (let i = 0; i < 3; i++) await owner.upload(`/owner/cars/${car.id}/photos`, {});
    await owner.upload(`/owner/cars/${car.id}/documents`, { type: 'rc' });
    for (const type of ['insurance', 'puc', 'permit']) await owner.upload(`/owner/cars/${car.id}/documents`, { type, expiry: '2035-01-01' });
    await owner.post(`/owner/cars/${car.id}/submit`).expect(200);

    const search = () => data(user.get(`/user/cars?lat=${here.lat}&lng=${here.lng}`));
    expect((await search()).total).toBe(0);
    await admin.post(`/admin/cars/${car.id}/review`, { decision: 'approve', revision: 1 }).expect(200);
    expect((await search()).total).toBe(1);

    const booking = await data(user.post('/user/bookings', { carId: car.id, plan: 'daily', qty: 1, start: new Date(Date.now() + 1_800_000), ...here }), 201);
    const url = `/bookings/${booking.id}`;
    const pay = await data(user.post(`/user${url}/pay`, { useWallet: true }), 201);
    await user.post(`/user/payments/${pay.checkout.paymentId}/mock-complete`).expect(200);
    await owner.post(`/owner${url}/accept`).expect(200);
    const { startOtp } = await data(user.get(`/user${url}`));
    await owner.post(`/owner${url}/handover`, { otp: startOtp, odometer: 100, fuelPercent: 90 }).expect(200);
    const { endOtp } = await data(user.post(`/user${url}/return-otp`));
    await owner.post(`/owner${url}/return`, { otp: endOtp, odometer: 250, fuelPercent: 90 }).expect(200);
    await user.post(`/user${url}/confirm-return`).expect(200);

    expect((await data(user.get('/user/wallet'))).balance).toBe(500000); // deposit wapas
    expect((await data(owner.get('/owner/earnings'))).summary.onHold).toBe(160000);

    const report = await data(admin.get('/admin/stats/dashboard'));
    expect(report.commission).toBe(40000);
  });
});
