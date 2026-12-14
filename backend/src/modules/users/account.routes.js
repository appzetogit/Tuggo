import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { KYC_TYPES, KycDocument, kycStatus, publicDoc } from '../kyc/kyc.model.js';
import { removeFile, saveFile, uploadSingle } from '../kyc/storage.js';
import { publicUser } from './user.model.js';

// User app aur Owner app dono ke liye same profile + KYC routes
export function accountRouter(role) {
  const router = Router();
  router.use(requireRole(role));

  router.get('/profile', async (req, res) => {
    const docs = await KycDocument.find({ userId: req.user._id });
    res.json({ success: true, data: { ...publicUser(req.user), kycStatus: kycStatus(role, docs) } });
  });

  router.patch('/profile', async (req, res) => {
    const body = z
      .object({ name: z.string().trim().min(2).max(80), email: z.email() })
      .partial()
      .parse(req.body);
    req.user.set(body);
    await req.user.save();
    res.json({ success: true, data: publicUser(req.user) });
  });

  router.get('/kyc', async (req, res) => {
    const docs = await KycDocument.find({ userId: req.user._id });
    res.json({ success: true, data: { status: kycStatus(role, docs), documents: docs.map(publicDoc) } });
  });

  router.post('/kyc', uploadSingle, async (req, res) => {
    const body = z
      .object({
        type: z.enum(KYC_TYPES),
        expiry: z.coerce.date().min(new Date(), 'Document has expired').optional(),
      })
      .refine((b) => b.type !== 'driving_licence' || b.expiry, {
        path: ['expiry'],
        message: 'Licence expiry date is required',
      })
      .parse(req.body ?? {});
    const file = await saveFile(req.file);

    // Re-upload par naya record (nayi id) banta hai, taaki admin purana dekh kar naya approve na kar de
    const old = await KycDocument.findOneAndDelete({ userId: req.user._id, type: body.type });
    if (old) await removeFile(old.fileName);
    const doc = await KycDocument.create({ userId: req.user._id, ...body, ...file });
    // Rejected owner naya document bheje to dobara approval queue me
    if (role === 'owner' && req.user.ownerApproval === 'rejected') {
      req.user.set({ ownerApproval: 'pending', ownerRejectReason: undefined });
      await req.user.save();
    }
    res.status(201).json({ success: true, data: publicDoc(doc) });
  });

  if (role === 'owner') {
    router.put('/bank', async (req, res) => {
      req.user.bank = z
        .object({
          accountName: z.string().trim().min(2),
          accountNumber: z.string().regex(/^\d{9,18}$/, 'Account number 9-18 digit'),
          ifsc: z.string().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code'),
        })
        .parse(req.body);
      await req.user.save();
      res.json({ success: true, data: publicUser(req.user) });
    });
  }

  return router;
}
