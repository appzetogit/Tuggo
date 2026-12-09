import mongoose from 'mongoose';
import { app } from './app.js';
import { connectDb } from './config/db.js';
import { env } from './config/env.js';
import { startJobs } from './jobs/index.js';
import { logger } from './utils/logger.js';

try {
  await connectDb();
} catch (err) {
  logger.error(`Database connect nahi hua (pehle "npm run db" chalayein): ${err.message}`);
  process.exit(1);
}
const server = app.listen(env.PORT, () => logger.info(`API running on http://localhost:${env.PORT}/api/v1`));
const jobs = startJobs();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    clearInterval(jobs);
    server.close(() => mongoose.disconnect().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
