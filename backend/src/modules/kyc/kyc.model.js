import mongoose from 'mongoose';

export const KYC_TYPES = ['driving_licence', 'id_proof'];
export const REQUIRED_KYC = { user: ['driving_licence', 'id_proof'], owner: ['id_proof'] };

const kycSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: KYC_TYPES, required: true },
    fileName: { type: String, required: true },
    mime: { type: String, required: true },
    expiry: Date,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    reason: String,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    reviewedAt: Date,
  },
  { timestamps: true },
);
kycSchema.index({ userId: 1, type: 1 }, { unique: true });

export const KycDocument = mongoose.model('KycDocument', kycSchema);

export const publicDoc = ({ _id, type, status, reason, expiry, mime, createdAt }) => ({
  id: _id,
  type,
  status,
  reason,
  expiry,
  mime,
  createdAt,
});

export function kycStatus(role, docs) {
  const states = REQUIRED_KYC[role].map((type) => {
    const doc = docs.find((d) => d.type === type);
    if (!doc) return 'missing';
    if (doc.expiry && doc.expiry < new Date()) return 'expired';
    return doc.status;
  });
  return ['rejected', 'expired', 'missing', 'pending'].find((s) => states.includes(s)) ?? 'approved';
}
