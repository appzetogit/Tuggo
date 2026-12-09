import { AuditLog } from './audit.model.js';

export const audit = (req, action, targetType, targetId, meta) =>
  AuditLog.create({ adminId: req.admin._id, action, targetType, targetId, meta });
