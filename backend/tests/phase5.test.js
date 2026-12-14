import { createHmac, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { env } from '../src/config/env.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { sweep } from '../src/modules/bookings/booking.service.js';
import { Car } from '../src/modules/cars/car.model.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { Payment } from '../src/modules/payments/payment.model.js';
import { User } from '../src/modules/users/user.model.js';
import { Wallet, WalletTxn } from '../src/modules/wallet/wallet.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const call = (token, method, url, body) => request(app)[method](`/api/v1${url}`).set(auth(token)).send(body);
const here = { lat: 18.52, lng: 73.85 };
const later = (days) => new Date(Date.now() + days * 86_400_000);

let admin;
let owner;
let user;
let userId;
let car;

const balance = async () => (await call(user, 'get', '/user/wallet')).body.data.balance;
const topup = async (amount) => {
  const { paymentId } = (await call(user, 'post', '/user/wallet/topup', { amount }).expect(201)).body.data;
  await call(user, 'post', `/user/payments/${paymentId}/mock-complete`).expect(200);
  return paymentId;
};
const book = async (extra = {}) =>
  (await call(user, 'post', '/user/bookings', { carId: car.id, plan: 'daily', qty: 1, start: new Date(Date.now() + 1_800_000), ...here, ...extra }).expect(201)).body.data;
const webhook = (body, secret = 'test-webhook-secret') => {
  const raw = JSON.stringify(body);
  return request(app)
    .post('/api/v1/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-signature', createHmac('sha256', secret).update(raw).digest('hex'))
    .send(raw);
};

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test5?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  const o = await User.create({ phone: '9000000050', roles: ['owner'], ownerApproval: 'approved' });
  owner = (await issueTokens(o._id, 'user')).accessToken;
  const u = await User.create({ phone: '9000000051', roles: ['user'] });
  userId = u._id;
  user = (await issueTokens(u._id, 'user')).accessToken;
  const doc = { fileName: 'x', mime: 'image/png', status: 'approved' };
  await KycDocument.create({ ...doc, userId: o._id, type: 'id_proof' });
  await KycDocument.create({ ...doc, userId, type: 'id_proof' });
  await KycDocument.create({ ...doc, userId, type: 'driving_licence', expiry: new Date('2035-01-01') });
  const brand = await Brand.create({ name: 'B' });
  const model = await CarModel.create({ brandId: brand._id, name: 'M', category: 'suv', seats: 5, fuel: 'petrol', transmission: 'manual' });
  car = await Car.create({
    ownerId: o._id, modelId: model._id, regNo: 'PAY1', year: 2022, status: 'approved', instantBooking: true,
    location: { type: 'Point', coordinates: [here.lng, here.lat] },
    plans: { daily: { price: 200000, kmLimit: 200 }, monthly: { price: 3000000, kmLimit: 3000 } }, deposit: 500000,
  });
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('payments and wallet', () => {
  it('credits once even with duplicate verify and webhooks', async () => {
    const { paymentId, orderId } = (await call(user, 'post', '/user/wallet/topup', { amount: 100000 })).body.data;
    const event = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: orderId, amount: 100000 } } } };
    await webhook(event, 'wrong').expect(400);
    expect(await balance()).toBe(0);
    await Promise.all([webhook(event), webhook(event), webhook(event)]);
    await call(user, 'post', `/user/payments/${paymentId}/mock-complete`).expect(200);
    expect(await balance()).toBe(100000);
    expect(await WalletTxn.countDocuments({ userId })).toBe(1);
    await call(user, 'post', `/user/payments/${paymentId}/verify`, { razorpayPaymentId: 'pay_fake', signature: 'x'.repeat(64) }).expect(400);
  });

  it('splits wallet + gateway, and refunds to wallet on cancel', async () => {
    const booking = await book();
    const pay = (await call(user, 'post', `/user/bookings/${booking.id}/pay`, { useWallet: true }).expect(201)).body.data;
    expect([pay.walletAmount, pay.checkout.amount]).toEqual([100000, 600000]);
    expect(await balance()).toBe(100000); // payment hone tak nahi katta
    await call(user, 'post', `/user/payments/${pay.checkout.paymentId}/mock-complete`).expect(200);
    expect(await balance()).toBe(0);
    expect((await Booking.findById(booking.id)).status).toBe('confirmed');
    await call(owner, 'post', `/owner/bookings/${booking.id}/cancel`, { reason: 'busy' }).expect(200);
    expect(await balance()).toBe(700000);
  });

  it('pays fully from wallet; late gateway payment goes to wallet', async () => {
    const paid = await book();
    const res = await call(user, 'post', `/user/bookings/${paid.id}/pay`, { useWallet: true }).expect(200);
    expect(res.body.data.paid).toBe(true);
    expect(await balance()).toBe(0);
    await call(user, 'post', `/user/bookings/${paid.id}/cancel`).expect(200);

    const late = await book();
    const pay = (await call(user, 'post', `/user/bookings/${late.id}/pay`, {}).expect(201)).body.data;
    await call(user, 'post', `/user/bookings/${late.id}/cancel`).expect(200);
    const before = await balance();
    await call(user, 'post', `/user/payments/${pay.checkout.paymentId}/mock-complete`).expect(200);
    expect(await balance()).toBe(before + 700000);
    expect((await Booking.findById(late.id)).status).toBe('cancelled');
  });

  it('collects monthly installments, blocks new booking while overdue, force-returns a stuck trip', async () => {
    await Wallet.updateOne({ userId }, { balance: 0 });
    const booking = await book({ plan: 'monthly', qty: 2, start: later(1) });
    expect(booking.price.payableNow).toBe(3500000);
    expect(booking.dues).toHaveLength(1);
    await call(user, 'post', `/user/bookings/${booking.id}/pay-mock`).expect(200);
    await Booking.updateOne(
      { _id: booking.id },
      { status: 'ongoing', 'dues.0.dueDate': later(-1), pickup: { at: later(-2), odometer: 0, fuelPercent: 50 } },
    );
    await sweep();
    expect((await Booking.findById(booking.id)).dues[0].paidAt).toBeUndefined();
    await call(user, 'post', '/user/bookings', { carId: car.id, plan: 'daily', qty: 1, start: later(90), ...here }).expect(409);
    const attention = await call(admin, 'get', '/admin/bookings?attention=true').expect(200);
    expect(attention.body.data.total).toBe(1);

    await topup(3000000);
    await call(user, 'post', `/user/bookings/${booking.id}/pay-dues`).expect(200);
    expect(await balance()).toBe(0);

    await call(admin, 'post', `/admin/bookings/${booking.id}/force-return`, {
      odometer: 100, fuelPercent: 50, returnedAt: new Date(), note: 'OTP nahi mila',
    }).expect(200);
    await call(admin, 'post', `/admin/bookings/${booking.id}/resolve`, { note: 'ok', charges: [{ type: 'damage', amount: 600000 }] }).expect(200);
    const done = await Booking.findById(booking.id);
    expect(done.settlement.balanceDue).toBe(100000);
    expect(done.dues.at(-1)).toMatchObject({ kind: 'balance', amount: 100000 });
    await topup(100000);
    await sweep();
    expect((await Booking.findById(booking.id)).dues.at(-1).paidAt).toBeTruthy();
    expect(await balance()).toBe(0);
  });

  it('admin adjustment is audited, idempotent and never goes negative', async () => {
    const body = { phone: '9000000051', amount: 5000, reason: 'Goodwill', requestId: randomUUID() };
    await call(admin, 'post', '/admin/finance/adjust', body).expect(200);
    await call(admin, 'post', '/admin/finance/adjust', body).expect(200);
    expect(await balance()).toBe(5000);
    await call(admin, 'post', '/admin/finance/adjust', { ...body, amount: -9000, requestId: randomUUID() }).expect(409);
    await call(user, 'post', '/admin/finance/adjust', body).expect(403);
    const sum = (await WalletTxn.find({ userId })).reduce((s, t) => s + t.amount, 0);
    expect(await Payment.countDocuments({ status: 'paid' })).toBeGreaterThan(0);
    expect(sum).toBeGreaterThanOrEqual(5000);
  });
});

describe('razorpay verify', () => {
  it('credits only when the gateway says the money is captured', async () => {
    const u = await User.create({ phone: '9000000599', roles: ['user'] });
    const token = (await issueTokens(u._id, 'user')).accessToken;
    const payment = await Payment.create({ userId: u._id, purpose: 'topup', amount: 5000, gateway: 'razorpay', orderId: 'order_cap1' });
    env.RAZORPAY_KEY_SECRET = 'test-secret';
    const body = {
      razorpayPaymentId: 'pay_cap1',
      signature: createHmac('sha256', 'test-secret').update('order_cap1|pay_cap1').digest('hex'),
    };
    const verify = () => call(token, 'post', `/user/payments/${payment.id}/verify`, body);
    const real = { order_id: 'order_cap1', amount: 5000, currency: 'INR', status: 'captured' };
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      for (const [reply, status] of [[{ ...real, status: 'authorized' }, 409], [{ ...real, amount: 100 }, 400], [{ ...real, order_id: 'order_x' }, 400]]) {
        spy.mockResolvedValueOnce(Response.json(reply));
        await verify().expect(status);
      }
      spy.mockRejectedValueOnce(new Error('network'));
      await verify().expect(502);
      expect(await Wallet.findOne({ userId: u._id })).toBeNull();
      spy.mockResolvedValueOnce(Response.json(real));
      await verify().expect(200);
      await verify().expect(200); // dobara: gateway se poochhe bina, paisa ek hi baar
      expect((await Wallet.findOne({ userId: u._id })).balance).toBe(5000);
    } finally {
      spy.mockRestore();
      env.RAZORPAY_KEY_SECRET = '';
    }
  });
});
