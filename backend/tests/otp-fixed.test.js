import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { sms } from '../src/modules/auth/sms.js';

const api = () => request(app);

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test_otp?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterAll(async () => {
  env.OTP_FIXED_CODE = undefined;
  vi.restoreAllMocks();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('OTP_FIXED_CODE (sirf testing)', () => {
  it('set hone par fixed code se login hota hai aur SMS nahi jata', async () => {
    env.OTP_FIXED_CODE = '1234';
    const send = vi.spyOn(sms, 'sendOtp').mockResolvedValue();
    await api().post('/api/v1/auth/otp/request').send({ phone: '9000000001' }).expect(200);
    expect(send).not.toHaveBeenCalled();
    await api().post('/api/v1/auth/otp/verify').send({ phone: '9000000001', otp: '9999', role: 'user' }).expect(400);
    const res = await api().post('/api/v1/auth/otp/verify').send({ phone: '9000000001', otp: '1234', role: 'user' }).expect(200);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  it('set na ho to 4 digit code se login nahi hota', async () => {
    env.OTP_FIXED_CODE = undefined;
    vi.spyOn(sms, 'sendOtp').mockResolvedValue();
    await api().post('/api/v1/auth/otp/request').send({ phone: '9000000002' }).expect(200);
    await api().post('/api/v1/auth/otp/verify').send({ phone: '9000000002', otp: '1234', role: 'user' }).expect(400);
  });
});
