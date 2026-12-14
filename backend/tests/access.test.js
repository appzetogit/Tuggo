import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';

const url = (path) => `/api/v1${path}`;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const get = (t, path) => request(app).get(url(path)).set(auth(t));
const send = (method, t, path, body) => request(app)[method](url(path)).set(auth(t)).send(body);
const login = (email, password) => request(app).post(url('/auth/admin/login')).send({ email, password });

let root;
let rootId;

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test_access?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'Root', email: 'root@test.local', passwordHash: await bcrypt.hash('root-pass-123', 4) });
  rootId = String(a._id);
  root = (await login('root@test.local', 'root-pass-123').expect(200)).body.data.accessToken;
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('admin access control', () => {
  const staff = { name: 'Staff', email: 'Staff@Test.local', password: 'staff-pass-123', permissions: ['cars:view', 'users:manage'] };
  let id;
  let token;
  let cookie;

  it('super admin creates an admin; password hash never leaves', async () => {
    const res = await send('post', root, '/admin/team', staff).expect(201);
    id = res.body.data.id;
    expect(res.body.data).toMatchObject({ email: 'staff@test.local', role: 'admin', isActive: true });
    expect(res.text).not.toContain('passwordHash');
    await send('post', root, '/admin/team', staff).expect(409);
    await send('post', root, '/admin/team', { ...staff, email: 'x@test.local', permissions: ['team:manage'] }).expect(400);
    await send('post', root, '/admin/team', { ...staff, email: 'x@test.local', role: 'super_admin' }).expect(201);
    expect((await Admin.findOne({ email: 'x@test.local' })).role).toBe('admin');
    const login1 = await login('staff@test.local', staff.password).expect(200);
    token = login1.body.data.accessToken;
    cookie = login1.headers['set-cookie'];
  });

  it('enforces view and manage per module', async () => {
    await get(token, '/admin/cars').expect(200);
    await send('post', token, `/admin/cars/${rootId}/activate`).expect(403);
    await get(token, '/admin/users').expect(200);
    await send('patch', token, `/admin/users/${rootId}/status`, { status: 'blocked' }).expect(404);
    for (const path of ['/admin/payouts', '/admin/finance/summary', '/admin/commission', '/admin/radius', '/admin/rules', '/admin/bookings', '/admin/catalog', '/admin/stats/dashboard', '/admin/team']) {
      await get(token, path).expect(403);
    }
    await get(token, '/admin/stats/report?by=day&from=2026-01-01&to=2026-01-02').expect(403);
    const alerts = (await get(token, '/admin/stats/alerts').expect(200)).body.data;
    expect(Object.keys(alerts)).toEqual(['carApprovals', 'ownerApprovals', 'kycDocs']);
  });

  it('permission change applies to the existing token', async () => {
    await send('patch', root, `/admin/team/${id}`, { permissions: ['payouts:view'] }).expect(200);
    await get(token, '/admin/cars').expect(403);
    await get(token, '/admin/payouts').expect(200);
  });

  it('super admin account cannot be changed from team', async () => {
    await send('patch', root, `/admin/team/${rootId}`, { isActive: false }).expect(403);
    await send('post', root, `/admin/team/${rootId}/password`, { password: 'whatever-123' }).expect(403);
  });

  it('own password change ends the old session', async () => {
    await send('post', token, '/auth/admin/password', { currentPassword: 'wrong', newPassword: 'staff-new-123' }).expect(400);
    await send('post', token, '/auth/admin/password', { currentPassword: staff.password, newPassword: 'staff-new-123' }).expect(200);
    await request(app).post(url('/auth/admin/refresh')).set('Cookie', cookie).expect(401);
    await login('staff@test.local', staff.password).expect(401);
    await login('staff@test.local', 'staff-new-123').expect(200);
  });

  it('reset and deactivate lock the admin out', async () => {
    const session = (await login('staff@test.local', 'staff-new-123')).headers['set-cookie'];
    await send('post', root, `/admin/team/${id}/password`, { password: 'reset-pass-123' }).expect(200);
    await request(app).post(url('/auth/admin/refresh')).set('Cookie', session).expect(401);
    await send('patch', root, `/admin/team/${id}`, { isActive: false }).expect(200);
    await get(token, '/admin/payouts').expect(403);
    await login('staff@test.local', 'reset-pass-123').expect(401);
  });
});
