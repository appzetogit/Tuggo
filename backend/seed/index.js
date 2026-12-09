import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDb } from '../src/config/db.js';
import { Admin } from '../src/modules/admins/admin.model.js';
import { Settings } from '../src/modules/settings/settings.model.js';

const seed = z
  .object({ SEED_ADMIN_EMAIL: z.email(), SEED_ADMIN_PASSWORD: z.string().min(8) })
  .parse(process.env);

await connectDb();
await Admin.init();
await Settings.init();

// $setOnInsert: dobara chalane par existing data overwrite nahi hota
await Admin.updateOne(
  { email: seed.SEED_ADMIN_EMAIL },
  {
    $setOnInsert: {
      name: 'Super Admin',
      role: 'super_admin',
      passwordHash: await bcrypt.hash(seed.SEED_ADMIN_PASSWORD, 12),
    },
  },
  { upsert: true },
);
await Settings.updateOne({ key: 'platform' }, { $setOnInsert: { key: 'platform' } }, { upsert: true });

console.log(`Seed done. Admin: ${seed.SEED_ADMIN_EMAIL} (password backend/.env me hai)`);
await mongoose.disconnect();
