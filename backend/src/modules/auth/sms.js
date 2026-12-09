import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';

// Local mode: OTP console me. Production me yahan SMS provider lagega.
export const sms = {
  async sendOtp(phone, code) {
    if (env.NODE_ENV === 'production') throw new ApiError(501, 'SMS provider configure nahi hai');
    logger.info(`OTP for ${phone}: ${code}`);
  },
};
