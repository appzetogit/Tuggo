import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { Admin, adminPassword, publicAdmin } from '../admins/admin.model.js';
import { publicUser, User } from '../users/user.model.js';
import { Otp, Session } from './auth.models.js';
import { sms } from './sms.js';
import { consumeRefresh, issueTokens, REFRESH_DAYS, revokeRefresh, sha256 } from './tokens.js';

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, skip: () => env.NODE_ENV === 'test' });
const phone = z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number');
const OTP_COOLDOWN_MS = 30_000;
const OTP_TTL_MS = 5 * 60_000;

authRouter.post('/otp/request', limiter, async (req, res) => {
  const body = z.object({ phone }).parse(req.body);
  const existing = await Otp.findOne({ phone: body.phone });
  if (existing && Date.now() - existing.sentAt < OTP_COOLDOWN_MS) {
    throw new ApiError(429, 'Please wait a moment before requesting a new OTP');
  }
  const code = env.OTP_FIXED_CODE ?? String(randomInt(100000, 1000000));
  await Otp.updateOne(
    { phone: body.phone },
    { codeHash: sha256(code), attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    { upsert: true },
  );
  if (!env.OTP_FIXED_CODE) await sms.sendOtp(body.phone, code);
  res.json({ success: true, data: { expiresInSeconds: OTP_TTL_MS / 1000 } });
});

authRouter.post('/otp/verify', limiter, async (req, res) => {
  const body = z
    .object({ phone, otp: z.string().regex(/^\d{4,6}$/), role: z.enum(['user', 'owner']) })
    .parse(req.body);

  // Attempt pehle count hota hai, taaki parallel guesses limit na tod sakein
  const record = await Otp.findOneAndUpdate(
    { phone: body.phone, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
  );
  if (!record || record.codeHash !== sha256(body.otp)) throw new ApiError(400, 'Incorrect or expired OTP');
  const used = await Otp.deleteOne({ _id: record._id, codeHash: record.codeHash });
  if (!used.deletedCount) throw new ApiError(400, 'Incorrect or expired OTP');

  const existing = await User.findOne({ phone: body.phone });
  if (existing && existing.status !== 'active') throw new ApiError(403, 'Account is blocked');
  const user = await User.findOneAndUpdate(
    { phone: body.phone },
    { $addToSet: { roles: body.role } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.json({ success: true, data: { ...(await issueTokens(user._id, 'user')), user: publicUser(user) } });
});

const refreshBody = z.object({ refreshToken: z.string().min(1) });

authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = refreshBody.parse(req.body);
  const id = await consumeRefresh(refreshToken, 'user');
  const user = await User.findById(id);
  if (user?.status !== 'active') throw new ApiError(403, 'Account is blocked');
  res.json({ success: true, data: await issueTokens(id, 'user') });
});

authRouter.post('/logout', async (req, res) => {
  await revokeRefresh(refreshBody.parse(req.body).refreshToken);
  res.json({ success: true });
});

// Admin: refresh token httpOnly cookie me, access token sirf memory me
const COOKIE = 'tuggo_admin_rt';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: env.NODE_ENV === 'production',
  path: '/api/v1/auth/admin',
};

async function startAdminSession(res, admin) {
  const { accessToken, refreshToken } = await issueTokens(admin._id, 'admin');
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, maxAge: REFRESH_DAYS * 86_400_000 });
  res.json({ success: true, data: { accessToken, admin: publicAdmin(admin) } });
}

authRouter.post('/admin/login', limiter, async (req, res) => {
  const body = z.object({ email: z.email(), password: z.string().min(1) }).parse(req.body);
  const admin = await Admin.findOne({ email: body.email.toLowerCase() }).select('+passwordHash');
  if (!admin?.isActive || !(await bcrypt.compare(body.password, admin.passwordHash))) {
    throw new ApiError(401, 'Incorrect email or password');
  }
  await startAdminSession(res, admin);
});

authRouter.post('/admin/refresh', cookieParser(), async (req, res) => {
  const admin = await Admin.findById(await consumeRefresh(req.cookies[COOKIE], 'admin'));
  if (!admin?.isActive) throw new ApiError(403, 'Access denied');
  await startAdminSession(res, admin);
});

authRouter.post('/admin/logout', cookieParser(), async (req, res) => {
  await revokeRefresh(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, cookieOptions);
  res.json({ success: true });
});

authRouter.get('/admin/me', requireAdmin, (req, res) => {
  res.json({ success: true, data: publicAdmin(req.admin) });
});

// Apna password badlein; baaki sab jagah se logout ho jata hai
authRouter.post('/admin/password', limiter, requireAdmin, async (req, res) => {
  const body = z.object({ currentPassword: z.string().min(1), newPassword: adminPassword }).parse(req.body);
  const admin = await Admin.findById(req.admin._id).select('+passwordHash');
  if (!(await bcrypt.compare(body.currentPassword, admin.passwordHash))) {
    throw new ApiError(400, 'Current password is incorrect');
  }
  admin.passwordHash = await bcrypt.hash(body.newPassword, 12);
  await admin.save();
  await Session.deleteMany({ subjectId: admin._id, kind: 'admin' });
  await startAdminSession(res, admin);
});
