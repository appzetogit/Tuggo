import { sweep } from '../modules/bookings/booking.service.js';
import { logger } from '../utils/logger.js';
import { withLease } from './lease.js';

// Har minute; lease se pichhla run abhi chal raha ho ya doosre server par chal raha ho to skip
const LEASE_MS = 5 * 60_000;
export const runSweep = () => withLease('booking-sweep', LEASE_MS, () => sweep());

export const startJobs = () => setInterval(() => runSweep().catch((err) => logger.error(err)), 60_000);
