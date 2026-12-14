import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { AuditLog } from '../src/modules/audit/audit.model.js';
import { issueTokens } from '../src/modules/auth/tokens.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { Car } from '../src/modules/cars/car.model.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { Settings } from '../src/modules/settings/settings.model.js';
import { User } from '../src/modules/users/user.model.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const get = (t, url) => request(app).get(`/api/v1${url}`).set(auth(t));
const post = (t, url, body) => request(app).post(`/api/v1${url}`).set(auth(t)).send(body);
const patch = (t, url, body) => request(app).patch(`/api/v1${url}`).set(auth(t)).send(body);

let adminToken;
let viewerToken;
let userToken;
let ownerToken;
let userId;
let ownerId;
let carId;
let completedBookingId;
let ongoingBookingId;

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_test_reviews?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

  await Settings.create({ defaultRadiusKm: 25, maxRadiusKm: 50 });

  const superAdmin = await Admin.create({
    role: 'super_admin',
    name: 'Root',
    email: 'root@reviews.test',
    passwordHash: await bcrypt.hash('pass1234', 4),
  });
  const viewerAdmin = await Admin.create({
    role: 'admin',
    name: 'Viewer',
    email: 'viewer@reviews.test',
    passwordHash: await bcrypt.hash('pass1234', 4),
    permissions: ['reviews:view'],
  });
  adminToken = (await issueTokens(superAdmin._id, 'admin')).accessToken;
  viewerToken = (await issueTokens(viewerAdmin._id, 'admin')).accessToken;

  const user = await User.create({ phone: '9000000801', name: 'Renter One', roles: ['user'] });
  const owner = await User.create({ phone: '9000000802', name: 'Owner One', roles: ['owner'], ownerApproval: 'approved' });
  userId = user._id;
  ownerId = owner._id;
  userToken = (await issueTokens(user._id, 'user')).accessToken;
  ownerToken = (await issueTokens(owner._id, 'user')).accessToken;

  await KycDocument.create({ userId: owner._id, type: 'id_proof', fileName: 'id.png', mime: 'image/png', status: 'approved' });
  const brand = await Brand.create({ name: 'Maruti' });
  const model = await CarModel.create({
    brandId: brand._id,
    name: 'Swift',
    category: 'hatchback',
    seats: 5,
    fuel: 'petrol',
    transmission: 'manual',
  });
  const car = await Car.create({
    ownerId: owner._id,
    modelId: model._id,
    regNo: 'MH12REV001',
    year: 2024,
    address: 'Pune',
    location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    plans: { daily: { price: 200000, kmLimit: 200, minUnits: 1 } },
    photos: [
      { fileName: '1.png', mime: 'image/png' },
      { fileName: '2.png', mime: 'image/png' },
      { fileName: '3.png', mime: 'image/png' },
    ],
    documents: [
      { type: 'rc', fileName: 'rc.png', mime: 'image/png', expiry: new Date('2030-01-01') },
      { type: 'insurance', fileName: 'ins.png', mime: 'image/png', expiry: new Date('2030-01-01') },
      { type: 'puc', fileName: 'puc.png', mime: 'image/png', expiry: new Date('2030-01-01') },
    ],
    status: 'approved',
  });
  carId = car._id;

  const completed = await Booking.create({
    userId,
    ownerId,
    carId,
    plan: 'daily',
    qty: 1,
    start: new Date('2026-11-01T10:00:00Z'),
    end: new Date('2026-11-02T10:00:00Z'),
    status: 'completed',
    paidAt: new Date('2026-11-01T09:00:00Z'),
    price: { rent: 200000, tax: 0, deposit: 0, payableNow: 200000 },
  });
  const ongoing = await Booking.create({
    userId,
    ownerId,
    carId,
    plan: 'daily',
    qty: 1,
    start: new Date('2026-12-01T10:00:00Z'),
    end: new Date('2026-12-02T10:00:00Z'),
    status: 'ongoing',
    paidAt: new Date('2026-12-01T09:00:00Z'),
    price: { rent: 200000, tax: 0, deposit: 0, payableNow: 200000 },
  });
  completedBookingId = completed._id;
  ongoingBookingId = ongoing._id;
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('reviews and feedback', () => {
  let userReviewId;
  let feedbackId;

  it('rejects reviews on non-completed bookings and duplicates', async () => {
    await post(userToken, `/user/bookings/${ongoingBookingId}/review`, { rating: 5 }).expect(409);

    const created = await post(userToken, `/user/bookings/${completedBookingId}/review`, {
      rating: 4,
      comment: 'Clean car and smooth pickup',
      tags: ['clean', 'smooth_pickup'],
    }).expect(201);
    userReviewId = created.body.data.id;
    expect(created.body.data).toMatchObject({ rating: 4, authorRole: 'user', status: 'published' });

    await post(userToken, `/user/bookings/${completedBookingId}/review`, { rating: 5 }).expect(409);
    expect(await Notification.countDocuments({ userId: ownerId, audience: 'owner' })).toBeGreaterThanOrEqual(1);
  });

  it('surfaces car rating in user search, detail, and reviews list', async () => {
    const searchRes = await get(userToken, '/user/cars?lat=18.5204&lng=73.8567').expect(200);
    expect(searchRes.body.data.items[0].rating).toEqual({ average: 4, count: 1 });

    const detailRes = await get(userToken, `/user/cars/${carId}`).expect(200);
    expect(detailRes.body.data.rating).toEqual({ average: 4, count: 1 });

    const listRes = await get(userToken, `/user/cars/${carId}/reviews`).expect(200);
    expect(listRes.body.data.summary).toEqual({ average: 4, count: 1 });
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].comment).toBe('Clean car and smooth pickup');

    const myRes = await get(userToken, '/user/reviews').expect(200);
    expect(myRes.body.data.items).toHaveLength(1);
  });

  it('allows owner to reply and review the renter', async () => {
    const ownerList = await get(ownerToken, `/owner/reviews?carId=${carId}`).expect(200);
    expect(ownerList.body.data.summary).toEqual({ average: 4, count: 1 });

    const replied = await post(ownerToken, `/owner/reviews/${userReviewId}/reply`, {
      text: 'Thank you for taking good care of the car!',
    }).expect(200);
    expect(replied.body.data.reply.text).toBe('Thank you for taking good care of the car!');

    const ownerReview = await post(ownerToken, `/owner/bookings/${completedBookingId}/review`, {
      rating: 5,
      comment: 'Great renter, returned on time',
      tags: ['on_time', 'polite'],
    }).expect(201);
    expect(ownerReview.body.data.authorRole).toBe('owner');
  });

  it('supports user and owner platform feedback', async () => {
    const fakeBookingId = new mongoose.Types.ObjectId();
    await post(userToken, '/user/feedback', {
      category: 'bug',
      message: 'Map pin could be clearer',
      bookingId: String(fakeBookingId),
    }).expect(404);

    const fb = await post(userToken, '/user/feedback', {
      category: 'service',
      rating: 5,
      subject: 'Great experience',
      message: 'Pickup and return worked smoothly.',
      bookingId: String(completedBookingId),
    }).expect(201);
    feedbackId = fb.body.data.id;
    expect(fb.body.data.status).toBe('new');

    const userList = await get(userToken, '/user/feedback').expect(200);
    expect(userList.body.data.items).toHaveLength(1);

    await post(ownerToken, '/owner/feedback', {
      category: 'feature',
      message: 'Please add bulk date blocking.',
    }).expect(201);
    const ownerList = await get(ownerToken, '/owner/feedback').expect(200);
    expect(ownerList.body.data.items).toHaveLength(1);
  });

  it('enforces admin permissions, moderates reviews, and updates feedback', async () => {
    await get(viewerToken, '/admin/reviews').expect(200);
    await get(viewerToken, '/admin/feedback').expect(200);
    await patch(viewerToken, `/admin/reviews/${userReviewId}`, { status: 'hidden' }).expect(403);
    await patch(viewerToken, `/admin/feedback/${feedbackId}`, { status: 'resolved' }).expect(403);

    const adminReviews = await get(adminToken, '/admin/reviews').expect(200);
    expect(adminReviews.body.data.items).toHaveLength(2);
    expect(adminReviews.body.data.stats).toEqual({ averageRating: 4, publishedCount: 2, hiddenCount: 0 });

    const carDetail = await get(adminToken, `/admin/cars/${carId}`).expect(200);
    expect(carDetail.body.data.rating).toEqual({ average: 4, count: 1 });
    expect(carDetail.body.data.reviews).toHaveLength(1);

    const bookingDetail = await get(adminToken, `/admin/bookings/${completedBookingId}`).expect(200);
    expect(bookingDetail.body.data.reviews).toHaveLength(2);

    const hidden = await patch(adminToken, `/admin/reviews/${userReviewId}`, {
      status: 'hidden',
      moderationNote: 'Moderated in test',
    }).expect(200);
    expect(hidden.body.data.status).toBe('hidden');

    const afterHide = await get(userToken, `/user/cars/${carId}/reviews`).expect(200);
    expect(afterHide.body.data.summary).toEqual({ average: 0, count: 0 });
    expect(afterHide.body.data.items).toHaveLength(0);

    const updatedFb = await patch(adminToken, `/admin/feedback/${feedbackId}`, {
      status: 'resolved',
      adminNote: 'Thank you for sharing!',
    }).expect(200);
    expect(updatedFb.body.data).toMatchObject({ status: 'resolved', adminNote: 'Thank you for sharing!' });

    expect(await AuditLog.countDocuments({ action: { $in: ['review.moderate', 'feedback.update'] } })).toBe(2);
  });
});
