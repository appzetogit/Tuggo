import mongoose from 'mongoose';

export const CATEGORIES = ['hatchback', 'sedan', 'suv', 'muv', 'luxury'];
export const FUELS = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'];
export const TRANSMISSIONS = ['manual', 'automatic'];

// Case-insensitive unique: "Maruti" aur "maruti" ek hi hain
const collation = { locale: 'en', strength: 2 };

const brandSchema = new mongoose.Schema(
  { name: { type: String, required: true, trim: true }, isActive: { type: Boolean, default: true } },
  { timestamps: true },
);
brandSchema.index({ name: 1 }, { unique: true, collation });

const modelSchema = new mongoose.Schema(
  {
    brandId: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: CATEGORIES, required: true },
    seats: { type: Number, required: true },
    fuel: { type: String, enum: FUELS, required: true },
    transmission: { type: String, enum: TRANSMISSIONS, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
modelSchema.index({ brandId: 1, name: 1, fuel: 1, transmission: 1 }, { unique: true, collation });

export const Brand = mongoose.model('Brand', brandSchema);
export const CarModel = mongoose.model('CarModel', modelSchema);
