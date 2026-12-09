import { Admin } from '../modules/admins/admin.model.js';
import { can, isSuper } from '../modules/admins/permissions.js';
import { verifyAccess } from '../modules/auth/tokens.js';
import { User } from '../modules/users/user.model.js';
import { ApiError } from '../utils/ApiError.js';

function readToken(req, kind) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new ApiError(401, 'Login required');
  let payload;
  try {
    payload = verifyAccess(token);
  } catch {
    throw new ApiError(401, 'Token invalid ya expired');
  }
  if (payload.kind !== kind) throw new ApiError(403, 'Access denied');
  return payload.sub;
}

export const requireRole = (role) => async (req, _res, next) => {
  const user = await User.findById(readToken(req, 'user'));
  if (!user || user.status !== 'active') throw new ApiError(403, 'Account blocked ya available nahi');
  if (!user.roles.includes(role)) throw new ApiError(403, 'Access denied');
  req.user = user;
  next();
};

export const requireAdmin = async (req, _res, next) => {
  const admin = await Admin.findById(readToken(req, 'admin'));
  if (!admin?.isActive) throw new ApiError(403, 'Access denied');
  req.admin = admin;
  next();
};

// requireAdmin ke baad. Padhne ke liye view, badalne ke liye manage chahiye
export const permit = (module) => (req, _res, next) => {
  const level = ['GET', 'HEAD'].includes(req.method) ? 'view' : 'manage';
  if (!can(req.admin, module, level)) throw new ApiError(403, 'Aapko is kaam ki permission nahi hai');
  next();
};

export const requireSuperAdmin = (req, _res, next) => {
  if (!isSuper(req.admin)) throw new ApiError(403, 'Sirf super admin ke liye');
  next();
};
