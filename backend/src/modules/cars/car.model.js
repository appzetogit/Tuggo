import mongoose from 'mongoose';

export const CAR_STATUS = ['draft', 'pending_approval', 'approved', 'paused', 'rejected', 'suspended'];
export const PLAN_TYPES = ['hourly', 'daily', 'weekly', 'monthly', 'yearly'];
export const DOC_TYPES = ['rc', 'insurance', 'puc', 'permit'];
export const MIN_PHOTOS = 3;
export const MAX_PHOTOS = 10;

const plan = new mongoose.Schema(
  { price: Number, kmLimit: Number, minUnits: { type: Number, default: 1 } }, // price paise me
  { _id: false },
);
const file = { fileName: { type: String, required: true }, mime: { type: String, required: true } };

const carSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    modelId: { type: mongoose.Schema.Types.ObjectId, ref: 'CarModel', required: true },
    regNo: { type: String, required: true, unique: true },
    year: { type: Number, required: true },
    color: String,
    address: String,
    location: {
      type: new mongoose.Schema(
        { type: { type: String, enum: ['Point'], required: true }, coordinates: { type: [Number], required: true } },
        { _id: false },
      ),
    },
    plans: Object.fromEntries(PLAN_TYPES.map((type) => [type, plan])),
    deposit: { type: Number, default: 0 },
    extraKmRate: { type: Number, default: 0 },
    instantBooking: { type: Boolean, default: false },
    photos: [new mongoose.Schema(file)],
    documents: [new mongoose.Schema({ ...file, type: { type: String, enum: DOC_TYPES }, expiry: Date })],
    status: { type: String, enum: CAR_STATUS, default: 'draft', index: true },
    reason: String,
    revision: { type: Number, default: 0 }, // har submit par badhta hai
    submittedAt: Date,
    resumePaused: Boolean,
    suspendedFrom: String,
    lockSeq: { type: Number, default: 0 }, // booking lock ke liye
  },
  { timestamps: true, optimisticConcurrency: true },
);
carSchema.index({ location: '2dsphere' });

export const Car = mongoose.model('Car', carSchema);
