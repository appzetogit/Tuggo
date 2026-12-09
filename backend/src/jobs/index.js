import { sweep } from '../modules/bookings/booking.service.js';
import { logger } from '../utils/logger.js';

export const startJobs = () => setInterval(() => sweep().catch((err) => logger.error(err)), 60_000);
