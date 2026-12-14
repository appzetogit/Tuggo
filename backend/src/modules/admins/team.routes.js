import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireSuperAdmin } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { audit } from '../audit/audit.js';
import { Session } from '../auth/auth.models.js';
import { Admin, adminPassword, publicAdmin } from './admin.model.js';
import { MODULES, PERMISSIONS } from './permissions.js';

const name = z.string().trim().min(2).max(60);
const permissions = z.array(z.enum(PERMISSIONS)).transform((list) => [...new Set(list)]);

export const teamRouter = Router();
teamRouter.use(requireAdmin, requireSuperAdmin);
teamRouter.param('id', validateId);

// Super admin account yahan se badla nahi ja sakta
const find = async (id) => {
  const admin = await Admin.findById(id);
  if (!admin) throw new ApiError(404, 'Admin not found');
  if (admin.role === 'super_admin') throw new ApiError(403, 'The super admin cannot be changed here');
  return admin;
};
const endSessions = (id) => Session.deleteMany({ subjectId: id, kind: 'admin' });

teamRouter.get('/', async (_req, res) => {
  const admins = await Admin.find().sort({ createdAt: 1, _id: 1 });
  res.json({ success: true, data: { items: admins.map(publicAdmin), modules: MODULES } });
});

teamRouter.post('/', async (req, res) => {
  const body = z.object({ name, email: z.email().toLowerCase(), password: adminPassword, permissions }).parse(req.body);
  if (await Admin.exists({ email: body.email })) throw new ApiError(409, 'An admin with this email already exists');
  const { password, ...fields } = body;
  const admin = await Admin.create({ ...fields, role: 'admin', passwordHash: await bcrypt.hash(password, 12) });
  await audit(req, 'admin.create', 'Admin', admin._id, { email: admin.email, permissions: body.permissions });
  res.status(201).json({ success: true, data: publicAdmin(admin) });
});

teamRouter.patch('/:id', async (req, res) => {
  const body = z.object({ name, permissions, isActive: z.boolean() }).partial().parse(req.body);
  const admin = await find(req.params.id);
  const before = { permissions: [...admin.permissions], isActive: admin.isActive };
  admin.set(body);
  await admin.save();
  if (body.isActive === false) await endSessions(admin._id);
  await audit(req, 'admin.update', 'Admin', admin._id, { before, after: body });
  res.json({ success: true, data: publicAdmin(admin) });
});

teamRouter.post('/:id/password', async (req, res) => {
  const body = z.object({ password: adminPassword }).parse(req.body);
  const admin = await find(req.params.id);
  admin.passwordHash = await bcrypt.hash(body.password, 12);
  await admin.save();
  await endSessions(admin._id);
  await audit(req, 'admin.password_reset', 'Admin', admin._id);
  res.json({ success: true });
});
