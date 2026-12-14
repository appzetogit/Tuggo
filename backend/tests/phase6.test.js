import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { cancel, complete, saveBooking } from '../src/modules/bookings/booking.service.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { taxCharged } from '../src/modules/payouts/earnings.js';
import { Earning, Payout } from '../src/modules/payouts/models.js';
import { balances } from '../src/modules/payouts/payout.service.js';
import { User } from '../src/modules/users/user.model.js';
import { Wallet } from '../src/modules/wallet/wallet.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const call = (token, method, url, body) => request(app)[method](`/api/v1${url}`).set(auth(token)).send(body);
const id = () => new mongoose.Types.ObjectId();

let admin;
let owner;
let ownerUser;

const makeBooking = (extra = {}) =>
  Booking.create({
    userId: id(), ownerId: ownerUser._id, carId: id(), start: new Date(), end: new Date(), status: 'returned', paidAt: new Date(),
    price: { rent: 1000000, tax: 180000, deposit: 500000, payableNow: 1680000 },
    commission: { percent: 15, source: 'global', onCharges: false },
    ...extra,
  });

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test6?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const a = await Admin.create({ role: 'super_admin', name: 'A', email: 'a@test.local', passwordHash: await bcrypt.hash('x', 4) });
  admin = (await issueTokens(a._id, 'admin')).accessToken;
  ownerUser = await User.create({ phone: '9000000060', roles: ['owner'], ownerApproval: 'approved' });
  owner = (await issueTokens(ownerUser._id, 'user')).accessToken;
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('commission', () => {
  it('resolves model, then category, then default', async () => {
    const brand = await Brand.create({ name: 'B' });
    const model = await CarModel.create({ brandId: brand._id, name: 'M', category: 'suv', seats: 5, fuel: 'petrol', transmission: 'manual' });
    const effective = async () => (await call(admin, 'get', '/admin/commission')).body.data.models[0];
    await call(admin, 'put', '/admin/commission/default', { percent: 10 }).expect(200);
    expect(await effective()).toMatchObject({ percent: 10, source: 'global' });
    await call(admin, 'put', '/admin/commission/rules', { scope: 'category', key: 'suv', percent: 12 }).expect(200);
    const rule = await call(admin, 'put', '/admin/commission/rules', { scope: 'model', key: model.id, percent: 20 }).expect(200);
    expect(await effective()).toMatchObject({ percent: 20, source: 'model' });
    await call(admin, 'delete', `/admin/commission/rules/${rule.body.data._id}`).expect(200);
    expect(await effective()).toMatchObject({ percent: 12, source: 'category' });
    await call(admin, 'put', '/admin/commission/rules', { scope: 'category', key: 'boat', percent: 5 }).expect(400);
    await call(owner, 'get', '/admin/commission').expect(403);
  });
});

describe('earnings and payouts', () => {
  it('books each trip once and the money adds up', async () => {
    const booking = await makeBooking();
    complete(booking, 'user');
    await saveBooking(booking);
    await saveBooking(booking);
    const e = await Earning.findOne({ bookingId: booking._id });
    expect([e.gross, e.commission, e.amount, e.tax]).toEqual([1000000, 150000, 850000, 180000]);
    // user ne diya - wapas mila = owner + admin + tax
    const wallet = await Wallet.findOne({ userId: booking.userId });
    expect(1680000 - wallet.balance).toBe(e.amount + e.commission + e.tax);
  });

  it('records the tax actually charged on monthly installments', () => {
    // 3 kist: 333333 + 333333 + 333334, har kist par 18% tax alag se round hota hai
    const booking = new Booking({
      price: {
        rent: 1000000, tax: 180000, deposit: 0, payableNow: 333333 + 60000,
        installments: [{ amount: 333333 }, { amount: 333333 }, { amount: 333334 }],
      },
      dues: [
        { kind: 'installment', amount: 333333 + 60000 },
        { kind: 'installment', amount: 333334 + 60000 },
        { kind: 'balance', amount: 999 },
      ],
    });
    expect(taxCharged(booking)).toBe(180000);
  });

  it('splits cancellation fee without tax', async () => {
    const booking = await makeBooking({ status: 'confirmed' });
    cancel(booking, 'user', 'late', 50);
    await saveBooking(booking);
    const e = await Earning.findOne({ bookingId: booking._id });
    expect([e.type, e.gross, e.amount, e.commission, e.tax]).toEqual(['cancellation', 500000, 250000, 250000, 90000]);
  });

  it('holds, pays once, and can release a cancelled payout', async () => {
    const create = () => call(admin, 'post', `/admin/payouts/owners/${ownerUser.id}`);
    const summary = async () => (await call(owner, 'get', '/owner/earnings')).body.data.summary;
    await create().expect(400); // bank nahi
    await ownerUser.updateOne({ bank: { accountName: 'O', accountNumber: '123456789012', ifsc: 'TEST0123456' } });
    await create().expect(409); // hold period
    await Earning.updateMany({}, { availableAt: new Date(Date.now() - 1000) });

    // jis booking ka paisa baaki hai uski earning ruki rehti hai
    const unpaid = await makeBooking({ dues: [{ kind: 'installment', dueDate: new Date(), amount: 5 }] });
    complete(unpaid, 'user');
    await saveBooking(unpaid);
    await Earning.updateOne({ bookingId: unpaid._id }, { availableAt: new Date(Date.now() - 1000) });
    expect(await summary()).toMatchObject({ available: 1100000, onHold: 850000 });

    const both = await Promise.all([create(), create()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const first = await Payout.findOne();
    expect(first.amount).toBe(1100000);
    await call(admin, 'post', `/admin/payouts/${first.id}/cancel`).expect(200);
    expect((await summary()).available).toBe(1100000);

    await create().expect(201);
    const second = await Payout.findOne({ status: 'pending' });
    await call(admin, 'post', `/admin/payouts/${second.id}/paid`, { utr: 'x' }).expect(400);
    await call(admin, 'post', `/admin/payouts/${second.id}/paid`, { utr: 'utr12345678' }).expect(200);
    await call(admin, 'post', `/admin/payouts/${second.id}/cancel`).expect(409);
    expect(await summary()).toMatchObject({ available: 0, processing: 0, paid: 1100000 });
    const seen = await call(owner, 'get', '/owner/earnings');
    expect(JSON.stringify(seen.body)).not.toContain('123456789012');
  });
});

describe('cancelled installment booking', () => {
  it('does not keep the owner share on hold forever', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const booking = await Booking.create({
      userId: new mongoose.Types.ObjectId(), ownerId, carId: new mongoose.Types.ObjectId(),
      start: new Date(Date.now() + 3_600_000), end: new Date(Date.now() + 90 * 86_400_000), status: 'confirmed', paidAt: new Date(),
      price: { rent: 300000, deposit: 0, payableNow: 100000 }, commission: { percent: 10 },
      dues: [{ kind: 'installment', dueDate: new Date(Date.now() + 30 * 86_400_000), amount: 100000 }],
    });
    cancel(booking, 'user', 'x', 50);
    await saveBooking(booking);
    expect(booking.dues).toHaveLength(0);
    const [row] = await balances(ownerId, new Date(Date.now() + 365 * 86_400_000));
    expect(row.available).toBeGreaterThan(0);
    expect(row.onHold).toBe(0);
  });
});
