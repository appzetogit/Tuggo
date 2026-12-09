// Ek demo "disputed" booking, taaki admin ka resolve flow dekh sakein
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { Car } from '../src/modules/cars/car.model.js';
import { User } from '../src/modules/users/user.model.js';

if (env.NODE_ENV !== 'development') throw new Error('Demo seed sirf development me');
await connectDb();
const car = await Car.findOne({ regNo: 'MH12DE1234' });
const user = await User.findOne({ phone: '9000000101' });
if (!car || !user) throw new Error('Pehle npm run seed:demo chalayein');

if (!(await Booking.exists({ carId: car._id, userId: user._id }))) {
  const at = (days) => new Date(Date.now() + days * 86_400_000);
  const history = ['payment_pending', 'requested', 'confirmed', 'ongoing', 'returned', 'disputed'].map((status, i) => ({
    status, by: 'system', at: at(-3 + i * 0.4), note: 'Demo data',
  }));
  await Booking.create({
    userId: user._id, ownerId: car.ownerId, carId: car._id, plan: 'daily', qty: 1, start: at(-2), end: at(-1),
    status: 'disputed', paidAt: at(-3),
    price: { rate: 200000, rent: 200000, tax: 0, taxPercent: 0, deposit: 500000, total: 700000, payableNow: 700000, kmLimit: 200 },
    commission: { percent: 15, source: 'global', onCharges: false },
    policy: { returnReviewHours: 24 },
    pickup: { at: at(-2), odometer: 1000, fuelPercent: 80 },
    dropoff: { at: at(-1), odometer: 1250, fuelPercent: 80 },
    charges: [{ type: 'extra_km', amount: 50000, note: '50 km extra' }, { type: 'damage', amount: 300000, note: 'Bumper scratch' }],
    dispute: { reason: 'Scratch pickup se pehle ka tha', at: at(-0.5) },
    history,
  });
}
console.log('Demo booking ready');
await mongoose.disconnect();
