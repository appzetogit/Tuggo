import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { devCheckoutRouter } from './dev/checkout.js';
import { openapi } from './docs/openapi.js';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middlewares/error.js';
import { apiRouter } from './routes/index.js';
import { logger } from './utils/logger.js';

export const app = express();
if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN.split(',') }));
// Webhook signature raw body par banta hai
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(pinoHttp({ logger }));
app.use(rateLimit({ windowMs: 60_000, limit: 300 }));
// Docs sirf production ke bahar
if (env.NODE_ENV !== 'production') app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openapi));
// Test checkout page: sirf development aur test key ke saath
if (env.NODE_ENV === 'development' && env.RAZORPAY_KEY_ID.startsWith('rzp_test_')) app.use('/dev', devCheckoutRouter);
app.use('/api/v1', apiRouter);
app.use(notFound);
app.use(errorHandler);
