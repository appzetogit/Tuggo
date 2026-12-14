import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'platform', unique: true },
    defaultRadiusKm: { type: Number, default: 10, min: 1 },
    maxRadiusKm: { type: Number, default: 50, min: 1 },
    serviceOnlyInZones: { type: Boolean, default: false },
    defaultCommissionPercent: { type: Number, default: 15, min: 0, max: 100 },
    paymentHoldMinutes: { type: Number, default: 10 },
    ownerResponseMinutes: { type: Number, default: 30 },
    bookingBufferMinutes: { type: Number, default: 60 },
    taxPercent: { type: Number, default: 0 },
    freeCancelHours: { type: Number, default: 24 },
    lateCancelHours: { type: Number, default: 6 },
    lateCancelRefundPercent: { type: Number, default: 50 },
    lateGraceMinutes: { type: Number, default: 30 },
    lateFeeMultiplier: { type: Number, default: 1.5 },
    returnReviewHours: { type: Number, default: 24 },
    payoutHoldDays: { type: Number, default: 2 },
    cancellationOwnerPercent: { type: Number, default: 50 },
    commissionOnCharges: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Settings = mongoose.model('Settings', settingsSchema);
