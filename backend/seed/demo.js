// Local testing ke liye demo user + owner (pending KYC). Sirf development me.
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { KycDocument } from '../src/modules/kyc/kyc.model.js';
import { saveFile } from '../src/modules/kyc/storage.js';
import { User } from '../src/modules/users/user.model.js';

if (env.NODE_ENV !== 'development') throw new Error('Demo seed sirf development me');

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const people = [
  { phone: '9000000101', name: 'Demo Renter', roles: ['user'], docs: ['driving_licence', 'id_proof'] },
  { phone: '9000000102', name: 'Demo Owner', roles: ['owner'], docs: ['id_proof'] },
];

await connectDb();
for (const { docs, ...person } of people) {
  if (await User.exists({ phone: person.phone })) continue;
  const user = await User.create(person);
  for (const type of docs) {
    const file = await saveFile({ buffer: PIXEL });
    await KycDocument.create({ userId: user._id, type, ...file, expiry: type === 'driving_licence' ? new Date('2030-01-01') : undefined });
  }
}
console.log('Demo data ready');
await mongoose.disconnect();
