import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGO_URI: z.string().min(1),
  CORS_ORIGIN: z.string().default('http://localhost:5174'),
  JWT_SECRET: z.string().min(32),
  UPLOAD_DIR: z.string().default('uploads'),
  // Nginx/load balancer ke peeche: kitne proxy hops (0 = koi nahi). Isi se rate limit asli IP dekhta hai
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  // SIRF testing: set karne par login OTP hamesha yahi code hota hai (SMS nahi jata). Launch se pehle khali karein
  OTP_FIXED_CODE: z.string().regex(/^\d{4,6}$/, 'Must be 4 to 6 digits').optional().or(z.literal('').transform(() => undefined)),
  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
});

export const env = schema
  .refine((e) => e.NODE_ENV === 'production' || !e.RAZORPAY_KEY_ID.startsWith('rzp_live_'), {
    message: 'Live Razorpay keys are not allowed in development',
    path: ['RAZORPAY_KEY_ID'],
  })
  .refine((e) => e.NODE_ENV !== 'production' || (!e.CORS_ORIGIN.includes('*') && !e.JWT_SECRET.startsWith('change-me')), {
    message: 'Production needs a specific CORS_ORIGIN and a new JWT_SECRET',
    path: ['NODE_ENV'],
  })
  .parse(process.env);
