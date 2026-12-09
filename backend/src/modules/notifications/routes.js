import { Router } from 'express';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateId } from '../../utils/validateId.js';
import { Notification } from './notification.model.js';

export function notificationRouter(role) {
  const router = Router();
  router.use(requireRole(role));
  router.param('id', validateId);
  const mine = (req) => ({ userId: req.user._id, audience: role });

  router.get('/', async (req, res) => {
    const [items, unread] = await Promise.all([
      Notification.find(mine(req)).sort({ createdAt: -1 }).limit(50),
      Notification.countDocuments({ ...mine(req), readAt: null }),
    ]);
    res.json({ success: true, data: { items, unread } });
  });

  router.post('/:id/read', async (req, res) => {
    const found = await Notification.updateOne({ ...mine(req), _id: req.params.id }, { readAt: new Date() });
    if (!found.matchedCount) throw new ApiError(404, 'Notification not found');
    res.json({ success: true });
  });

  return router;
}
