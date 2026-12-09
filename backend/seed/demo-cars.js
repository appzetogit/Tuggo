// Demo catalog + ek pending car (demo owner ki). Pehle `npm run seed:demo`.
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Car, DOC_TYPES } from '../src/modules/cars/car.model.js';
import { Brand, CarModel } from '../src/modules/catalog/catalog.models.js';
import { saveFile } from '../src/modules/kyc/storage.js';
import { User } from '../src/modules/users/user.model.js';

if (env.NODE_ENV !== 'development') throw new Error('Demo seed sirf development me');

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
await connectDb();
const owner = await User.findOne({ phone: '9000000102' });
if (!owner) throw new Error('Pehle npm run seed:demo chalayein');

if (!(await Car.exists({ regNo: 'MH12DE1234' }))) {
  const brand = (await Brand.findOne({ name: 'Maruti' })) ?? (await Brand.create({ name: 'Maruti' }));
  const spec = { brandId: brand._id, name: 'Swift', category: 'hatchback', seats: 5, fuel: 'petrol', transmission: 'manual' };
  const model = (await CarModel.findOne({ brandId: brand._id, name: 'Swift' })) ?? (await CarModel.create(spec));
  const file = () => saveFile({ buffer: PIXEL }, 'cars');
  await Car.create({
    ownerId: owner._id,
    modelId: model._id,
    regNo: 'MH12DE1234',
    year: 2023,
    color: 'White',
    address: 'Shivajinagar, Pune',
    location: { type: 'Point', coordinates: [73.8567, 18.5204] },
    plans: { hourly: { price: 15000, kmLimit: 10, minUnits: 4 }, daily: { price: 200000, kmLimit: 200 } },
    deposit: 500000,
    extraKmRate: 1000,
    photos: [await file(), await file(), await file()],
    documents: await Promise.all(
      DOC_TYPES.map(async (type) => ({ ...(await file()), type, expiry: type === 'rc' ? undefined : new Date('2030-01-01') })),
    ),
    status: 'pending_approval',
    revision: 1,
    submittedAt: new Date(),
  });
}
console.log('Demo car ready');
await mongoose.disconnect();
