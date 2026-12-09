import { Router } from 'express';
import { teamRouter } from '../modules/admins/team.routes.js';
import { adminRouter } from '../modules/admin/admin.routes.js';
import { adminBookingRouter } from '../modules/bookings/admin.routes.js';
import { ownerBookingRouter } from '../modules/bookings/owner.routes.js';
import { userBookingRouter } from '../modules/bookings/user.routes.js';
import { userPaymentRouter, walletRouter, webhookRouter } from '../modules/payments/payment.routes.js';
import { financeRouter } from '../modules/wallet/admin.routes.js';
import { commissionRouter } from '../modules/commission/routes.js';
import { ownerEarningsRouter, payoutRouter } from '../modules/payouts/routes.js';
import { notificationRouter } from '../modules/notifications/routes.js';
import { statsRouter } from '../modules/reports/routes.js';
import { rulesRouter } from '../modules/settings/rules.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { adminCarRouter } from '../modules/cars/admin.routes.js';
import { blockRouter } from '../modules/cars/block.routes.js';
import { userCarRouter } from '../modules/search/search.routes.js';
import { radiusRouter } from '../modules/settings/admin.routes.js';
import { ownerCarRouter } from '../modules/cars/owner.routes.js';
import { adminCatalogRouter, ownerCatalogRouter } from '../modules/catalog/catalog.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import {
  adminFeedbackRouter,
  adminReviewRouter,
  feedbackRouter,
  ownerReviewRouter,
  userReviewRouter,
} from '../modules/reviews/review.routes.js';
import { accountRouter } from '../modules/users/account.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/owner/cars/:id/blocks', blockRouter);
apiRouter.use('/owner/cars', ownerCarRouter);
apiRouter.use('/user/cars', userCarRouter);
apiRouter.use('/user/bookings', userBookingRouter);
apiRouter.use('/owner/bookings', ownerBookingRouter);
apiRouter.use('/admin/bookings', adminBookingRouter);
apiRouter.use('/admin/rules', rulesRouter);
apiRouter.use('/admin/finance', financeRouter);
apiRouter.use('/admin/stats', statsRouter);
apiRouter.use('/user/notifications', notificationRouter('user'));
apiRouter.use('/owner/notifications', notificationRouter('owner'));
apiRouter.use('/user/reviews', userReviewRouter);
apiRouter.use('/owner/reviews', ownerReviewRouter);
apiRouter.use('/user/feedback', feedbackRouter('user'));
apiRouter.use('/owner/feedback', feedbackRouter('owner'));
apiRouter.use('/admin/reviews', adminReviewRouter);
apiRouter.use('/admin/feedback', adminFeedbackRouter);
apiRouter.use('/admin/commission', commissionRouter);
apiRouter.use('/admin/payouts', payoutRouter);
apiRouter.use('/owner/earnings', ownerEarningsRouter);
apiRouter.use('/user/wallet', walletRouter);
apiRouter.use('/user/payments', userPaymentRouter);
apiRouter.use('/payments/webhook', webhookRouter);
apiRouter.use('/admin/radius', radiusRouter);
apiRouter.use('/owner/catalog', ownerCatalogRouter);
apiRouter.use('/admin/cars', adminCarRouter);
apiRouter.use('/admin/catalog', adminCatalogRouter);
apiRouter.use('/user', accountRouter('user'));
apiRouter.use('/owner', accountRouter('owner'));
apiRouter.use('/admin/team', teamRouter);
apiRouter.use('/admin', adminRouter);
