import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { permit, requireAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { AuditLog } from '../audit/audit.model.js';
import { Session } from '../auth/auth.models.js';
import { KycDocument, kycStatus, publicDoc } from '../kyc/kyc.model.js';
import { filePath } from '../kyc/storage.js';
import { notify } from '../notifications/notification.model.js';
import { publicUser, User } from '../users/user.model.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);
adminRouter.use(['/users', '/kyc'], permit('users'));

adminRouter.param('id', (_req, _res, next, id) => {
  next(isValidObjectId(id) ? undefined : new ApiError(404, 'Not found'));
});

const audit = (req, action, targetType, targetId, meta) =>
  AuditLog.create({ adminId: req.admin._id, action, targetType, targetId, meta });

const summary = (user, docs) => ({
  ...publicUser(user),
  kyc: Object.fromEntries(user.roles.map((role) => [role, kycStatus(role, docs)])),
  pendingDocs: docs.filter((d) => d.status === 'pending').length,
});

adminRouter.get('/users', async (req, res) => {
  const query = z
    .object({
      role: z.enum(['user', 'owner']).optional(),
      status: z.enum(['active', 'blocked']).optional(),
      pendingKyc: z.enum(['true']).optional(),
      ownerApproval: z.enum(['pending', 'approved', 'rejected']).optional(),
      search: z.string().trim().max(60).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    })
    .parse(req.query);

  const filter = {};
  if (query.role) filter.roles = query.role;
  if (query.status) filter.status = query.status;
  if (query.ownerApproval) Object.assign(filter, { roles: 'owner', ownerApproval: query.ownerApproval });
  if (query.pendingKyc) filter._id = { $in: await KycDocument.distinct('userId', { status: 'pending' }) };
  if (query.search) {
    const safe = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: safe }, { phone: safe }, { email: safe }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    User.countDocuments(filter),
  ]);
  const docs = await KycDocument.find({ userId: { $in: users.map((u) => u._id) } });
  const items = users.map((u) => summary(u, docs.filter((d) => d.userId.equals(u._id))));
  res.json({ success: true, data: { items, total, page: query.page, limit: query.limit } });
});

adminRouter.get('/users/:id', async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  const docs = await KycDocument.find({ userId: user._id }).sort({ type: 1 });
  res.json({ success: true, data: { ...summary(user, docs), documents: docs.map(publicDoc) } });
});

adminRouter.patch('/users/:id/status', async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'blocked']) }).parse(req.body);
  const user = await User.findByIdAndUpdate(req.params.id, { status }, { returnDocument: 'after' });
  if (!user) throw new ApiError(404, 'User not found');
  if (status === 'blocked') await Session.deleteMany({ subjectId: user._id, kind: 'user' });
  await audit(req, `user.${status}`, 'User', user._id);
  res.json({ success: true, data: publicUser(user) });
});

adminRouter.patch('/users/:id/owner-approval', async (req, res) => {
  const body = z
    .object({ status: z.enum(['approved', 'rejected']), reason: z.string().trim().max(300).optional() })
    .refine((b) => b.status !== 'rejected' || b.reason, { path: ['reason'], message: 'Reason required' })
    .parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user?.roles.includes('owner')) throw new ApiError(404, 'Owner not found');
  if (body.status === 'approved' && kycStatus('owner', await KycDocument.find({ userId: user._id })) !== 'approved') {
    throw new ApiError(400, 'Approve the owner\'s KYC first');
  }
  user.set({ ownerApproval: body.status, ownerRejectReason: body.status === 'rejected' ? body.reason : undefined });
  await user.save();
  await notify([{ userId: user._id, audience: 'owner', title: `Owner account ${body.status}`, body: user.ownerRejectReason }]);
  await audit(req, `owner.${body.status}`, 'User', user._id, { reason: body.reason });
  res.json({ success: true, data: publicUser(user) });
});

adminRouter.get('/kyc/:id/file', async (req, res) => {
  const doc = await KycDocument.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Document not found');
  res.type(doc.mime).set('Cache-Control', 'no-store');
  res.sendFile(filePath(doc.fileName), { dotfiles: 'allow' });
});

adminRouter.patch('/kyc/:id', async (req, res) => {
  const body = z
    .object({ status: z.enum(['approved', 'rejected']), reason: z.string().trim().max(300).optional() })
    .refine((b) => b.status !== 'rejected' || b.reason, { path: ['reason'], message: 'Reason required' })
    .parse(req.body);
  const doc = await KycDocument.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    {
      status: body.status,
      reason: body.status === 'rejected' ? body.reason : null,
      reviewedBy: req.admin._id,
      reviewedAt: new Date(),
    },
    { returnDocument: 'after' },
  );
  if (!doc) throw new ApiError(409, 'This document was already reviewed or replaced');
  const owner = await User.findById(doc.userId);
  await notify(
    (owner?.roles ?? []).map((audience) => ({
      userId: doc.userId,
      audience,
      title: `KYC document ${body.status === 'approved' ? 'approved' : 'rejected'}`,
      body: doc.reason,
    })),
  );
  await audit(req, `kyc.${body.status}`, 'KycDocument', doc._id, { userId: doc.userId, reason: body.reason });
  res.json({ success: true, data: publicDoc(doc) });
});
