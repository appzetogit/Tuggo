import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { Session } from './auth.models.js';

export const REFRESH_DAYS = 30;
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const signAccess = (subjectId, kind) =>
  jwt.sign({ kind }, env.JWT_SECRET, { subject: String(subjectId), expiresIn: '15m' });

export const verifyAccess = (token) => jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });

export async function issueTokens(subjectId, kind) {
  const refreshToken = randomBytes(48).toString('base64url');
  await Session.create({
    subjectId,
    kind,
    tokenHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
  });
  return { accessToken: signAccess(subjectId, kind), refreshToken };
}

// Refresh token ek hi baar chalta hai (rotation)
export async function consumeRefresh(token, kind) {
  const session =
    token &&
    (await Session.findOneAndDelete({ tokenHash: sha256(token), kind, expiresAt: { $gt: new Date() } }));
  if (!session) throw new ApiError(401, 'Session expired. Please log in again.');
  return session.subjectId;
}

export const revokeRefresh = async (token) => {
  if (token) await Session.deleteOne({ tokenHash: sha256(token) });
};
