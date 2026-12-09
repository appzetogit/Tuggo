import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { sms } from '../src/modules/auth/sms.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const api = () => request(app);
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const adminCreds = { email: 'a@test.local', password: 'test-pass-123' };
let otp;
let adminToken;

async function login(phone, role) {
  await api().post('/api/v1/auth/otp/request').send({ phone }).expect(200);
  const res = await api().post('/api/v1/auth/otp/verify').send({ phone, otp, role }).expect(200);
  return res.body.data;
}

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test1?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  vi.spyOn(sms, 'sendOtp').mockImplementation(async (_phone, code) => {
    otp = code;
  });
  await Admin.create({ role: 'super_admin', name: 'A', email: adminCreds.email, passwordHash: await bcrypt.hash(adminCreds.password, 4) });
  const res = await api().post('/api/v1/auth/admin/login').send(adminCreds);
  adminToken = res.body.data.accessToken;
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('auth', () => {
  it('locks OTP after 5 wrong attempts', async () => {
    const phone = '9000000001';
    await api().post('/api/v1/auth/otp/request').send({ phone }).expect(200);
    await api().post('/api/v1/auth/otp/request').send({ phone }).expect(429);
    const wrong = otp === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) {
      await api().post('/api/v1/auth/otp/verify').send({ phone, otp: wrong, role: 'user' }).expect(400);
    }
    await api().post('/api/v1/auth/otp/verify').send({ phone, otp, role: 'user' }).expect(400);
  });

  it('rotates refresh token and separates roles', async () => {
    const { accessToken, refreshToken } = await login('9000000002', 'user');
    await api().get('/api/v1/user/profile').set(bearer(accessToken)).expect(200);
    await api().get('/api/v1/owner/profile').set(bearer(accessToken)).expect(403);
    await api().get('/api/v1/admin/users').set(bearer(accessToken)).expect(403);
    await api().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
    await api().post('/api/v1/auth/refresh').send({ refreshToken }).expect(401);
  });

  it('admin refresh works through httpOnly cookie', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/admin/login').send(adminCreds);
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly');
    await agent.post('/api/v1/auth/admin/refresh').expect(200);
    await agent.post('/api/v1/auth/admin/logout').expect(200);
    await agent.post('/api/v1/auth/admin/refresh').expect(401);
    await api().post('/api/v1/auth/admin/login').send({ ...adminCreds, password: 'nope' }).expect(401);
  });
});

describe('KYC', () => {
  it('upload, review, then block', async () => {
    const { accessToken, user, refreshToken } = await login('9000000003', 'owner');
    const upload = (buf) =>
      api().post('/api/v1/owner/kyc').set(bearer(accessToken)).field('type', 'id_proof').attach('file', buf, 'id.png');

    await upload(Buffer.from('<script>')).expect(400);
    const first = (await upload(PNG).expect(201)).body.data;
    const second = (await upload(PNG).expect(201)).body.data;

    const review = (id, body) => api().patch(`/api/v1/admin/kyc/${id}`).set(bearer(adminToken)).send(body);
    await review(first.id, { status: 'approved' }).expect(409);
    await review(second.id, { status: 'rejected' }).expect(400);
    await api().get(`/api/v1/admin/kyc/${second.id}/file`).expect(401);
    await api().get(`/api/v1/admin/kyc/${second.id}/file`).set(bearer(adminToken)).expect(200);
    await review(second.id, { status: 'approved' }).expect(200);
    await review(second.id, { status: 'approved' }).expect(409);

    const profile = await api().get('/api/v1/owner/profile').set(bearer(accessToken));
    expect(profile.body.data.kycStatus).toBe('approved');

    const bank = await api()
      .put('/api/v1/owner/bank')
      .set(bearer(accessToken))
      .send({ accountName: 'Test Owner', accountNumber: '123456789012', ifsc: 'test0123456' })
      .expect(200);
    expect(JSON.stringify(bank.body)).not.toContain('123456789012');

    await api().patch(`/api/v1/admin/users/${user.id}/status`).set(bearer(adminToken)).send({ status: 'blocked' }).expect(200);
    await api().get('/api/v1/owner/profile').set(bearer(accessToken)).expect(403);
    await api().post('/api/v1/auth/refresh').send({ refreshToken }).expect(401);
    expect(await AuditLog.countDocuments()).toBe(2);
  });

  it('driving licence needs expiry', async () => {
    const { accessToken } = await login('9000000004', 'user');
    await api()
      .post('/api/v1/user/kyc')
      .set(bearer(accessToken))
      .field('type', 'driving_licence')
      .attach('file', PNG, 'dl.png')
      .expect(400);
  });
});
