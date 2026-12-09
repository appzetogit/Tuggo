import mongoose from 'mongoose';
import { BOOKING_MESSAGES } from '../notifications/booking.messages.js';
import { notify } from '../notifications/notification.model.js';

export const STATUSES = [
  'payment_pending', 'requested', 'confirmed', 'ongoing', 'returned',
  'disputed', 'completed', 'cancelled', 'rejected', 'expired',
];
export const SLOT_HOLDING = ['payment_pending', 'requested', 'confirmed', 'ongoing'];
export const CHARGE_TYPES = ['extra_km', 'late', 'damage', 'fuel', 'cleaning', 'other'];

const { ObjectId, Mixed } = mongoose.Schema.Types;
const inspection = new mongoose.Schema(
  { at: Date, odometer: Number, fuelPercent: Number },
  { _id: false },
);

const bookingSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', index: true },
    ownerId: { type: ObjectId, ref: 'User', index: true },
    carId: { type: ObjectId, ref: 'Car', required: true },
    plan: String,
    qty: Number,
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    status: { type: String, enum: STATUSES, required: true, index: true },
    // Booking ke time ka snapshot; baad me rate badle to bhi ye nahi badalta (paise me)
    price: Mixed,
    commission: Mixed,
    policy: Mixed,
    instantBooking: Boolean,
    holdExpiresAt: Date,
    respondBy: Date,
    paidAt: Date,
    startOtp: String,
    endOtp: String,
    endOtpAt: Date, // user ne return kab shuru kiya
    reviewFrom: Date, // aakhri owner charge; yahin se dispute window ginte hain
    issue: Mixed, // handover na hone ki shikayat, admin faisla karta hai
    otpAttempts: { type: Number, default: 0 },
    pickup: inspection,
    dropoff: inspection,
    photos: [{ stage: String, fileName: String, mime: String }],
    charges: [{ type: { type: String, enum: CHARGE_TYPES }, amount: Number, note: String }],
    dispute: Mixed,
    cancellation: Mixed,
    settlement: Mixed,
    // Baad me dene wala paisa: monthly kist ya deposit se zyada charges
    dues: [{ kind: { type: String, enum: ['installment', 'balance'] }, dueDate: Date, amount: Number, paidAt: Date }],
    history: [{ _id: false, status: String, by: String, at: Date, note: String }],
  },
  { timestamps: true, optimisticConcurrency: true },
);
bookingSchema.index({ carId: 1, start: 1, end: 1, status: 1 });

// Status badalte hi user aur owner ko notification, usi transaction me
bookingSchema.pre('save', function () {
  this.$locals.changed = this.isModified('history') ? this.history.at(-1)?.status : null;
});
bookingSchema.post('save', async function () {
  const [forUser, forOwner] = BOOKING_MESSAGES[this.$locals.changed] ?? [];
  const items = [
    forUser && { userId: this.userId, audience: 'user', title: forUser, bookingId: this._id },
    // Unpaid booking ki khabar owner ko nahi
    forOwner && this.paidAt && { userId: this.ownerId, audience: 'owner', title: forOwner, bookingId: this._id },
  ].filter(Boolean);
  await notify(items, this.$session());
});

export const Booking = mongoose.model('Booking', bookingSchema);

const blockSchema = new mongoose.Schema(
  {
    carId: { type: ObjectId, ref: 'Car', required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    reason: String,
  },
  { timestamps: true },
);
blockSchema.index({ carId: 1, from: 1, to: 1 });

export const CarBlock = mongoose.model('CarBlock', blockSchema);
