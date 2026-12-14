import { Car } from '../src/modules/cars/car.model.js';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { User } from '../src/modules/users/user.model.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
let admin;
let owner;
let other;
let ownerId;
let modelId;

const call = (token, method, url, body) => request(app)[method](`/api/v1${url}`).set(auth(token)).send(body);
const upload = (url, fields) => {
  const req = request(app).post(`/api/v1${url}`).set(auth(owner));
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  return req.attach('file', PNG, 'f.png');
};

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test2?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  const o = await User.create({ phone: '9000000010', roles: ['owner'], ownerApproval: 'approved' });
  const o2 = await User.create({ phone: '9000000011', roles: ['owner'], ownerApproval: 'approved' });
  ownerId = o._id;
  owner = (await issueTokens(o._id, 'user')).accessToken;
  other = (await issueTokens(o2._id, 'user')).accessToken;
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('catalog and car approval', () => {
  it('admin creates catalog; duplicate brand is rejected', async () => {
    const brand = (await call(admin, 'post', '/admin/catalog/brands', { name: 'Maruti' }).expect(201)).body.data;
    await call(admin, 'post', '/admin/catalog/brands', { name: 'maruti' }).expect(409);
    const model = await call(admin, 'post', '/admin/catalog/models', {
      brandId: brand._id, name: 'Swift', category: 'hatchback', seats: 5, fuel: 'petrol', transmission: 'manual',
    }).expect(201);
    modelId = model.body.data._id;
    await call(owner, 'post', '/admin/catalog/brands', { name: 'X' }).expect(403);
    const seen = await call(owner, 'get', '/owner/catalog').expect(200);
    expect(seen.body.data.models).toHaveLength(1);
  });

  it('owner can load own car files, others cannot', async () => {
    const car = await Car.create({ ownerId, modelId: new mongoose.Types.ObjectId(), regNo: 'MH12ZZ0001', year: 2022 });
    const url = `/owner/cars/${car.id}`;
    const saved = (await upload(`${url}/photos`, {}).expect(201)).body.data.photos[0];
    await call(owner, 'get', `${url}/files/${saved.id}`).expect(200);
    await call(owner, 'get', `${url}/files/${new mongoose.Types.ObjectId()}`).expect(404);
    await call(other, 'get', `${url}/files/${saved.id}`).expect(404);
  });

  it('full onboarding lifecycle', async () => {
    const car = (await call(owner, 'post', '/owner/cars', { modelId, regNo: 'mh 12 ab 1234', year: 2022 }).expect(201))
      .body.data;
    const url = `/owner/cars/${car.id}`;
    const adminUrl = `/admin/cars/${car.id}`;
    expect(car.regNo).toBe('MH12AB1234');
    await call(other, 'get', url).expect(404);
    await call(owner, 'post', `${url}/submit`).expect(400);

    for (let i = 0; i < 3; i++) await upload(`${url}/photos`, {}).expect(201);
    await upload(`${url}/documents`, { type: 'insurance' }).expect(400);
    await upload(`${url}/documents`, { type: 'rc' }).expect(201);
    for (const type of ['insurance', 'puc', 'permit']) {
      await upload(`${url}/documents`, { type, expiry: '2030-01-01' }).expect(201);
    }
    await call(owner, 'patch', url, {
      location: { lat: 18.52, lng: 73.85 },
      plans: { daily: { price: 200000, kmLimit: 200 } },
    }).expect(200);
    await call(owner, 'post', `${url}/submit`).expect(200);
    await call(owner, 'patch', url, { deposit: 1 }).expect(409);

    const approve = (revision) => call(admin, 'post', `${adminUrl}/review`, { decision: 'approve', revision });
    await approve(1).expect(400); // owner KYC pending
    await KycDocument.create({ userId: ownerId, type: 'id_proof', fileName: 'x.png', mime: 'image/png', status: 'approved' });
    await approve(0).expect(409); // purana revision
    await approve(1).expect(200);
    await approve(1).expect(409);

    // price change: approval bana rehta hai
    const priced = await call(owner, 'patch', url, { plans: { daily: { price: 250000, kmLimit: 200 } } }).expect(200);
    expect(priced.body.data.status).toBe('approved');
    await call(owner, 'patch', url, { plans: { daily: null } }).expect(400);

    // admin suspend: owner kuch nahi kar sakta
    await call(admin, 'post', `${adminUrl}/suspend`, { reason: 'check' }).expect(200);
    await call(owner, 'post', `${url}/resume`).expect(409);
    await call(owner, 'patch', url, { deposit: 1 }).expect(409);
    await call(admin, 'post', `${adminUrl}/activate`).expect(200);

    // paused car me naya photo: dobara approval, approve ke baad paused hi rahe
    await call(owner, 'post', `${url}/pause`).expect(200);
    const edited = await upload(`${url}/photos`, {}).expect(201);
    expect(edited.body.data.status).toBe('draft');
    await call(owner, 'post', `${url}/submit`).expect(200);
    expect((await approve(2).expect(200)).body.data.status).toBe('paused');

    const detail = await call(admin, 'get', adminUrl).expect(200);
    expect(detail.body.data.ownerKyc).toBe('approved');
    expect(JSON.stringify(detail.body)).not.toContain('fileName');
    await call(admin, 'get', `${adminUrl}/files/${detail.body.data.photos[0].id}`).expect(200);
  });
});
