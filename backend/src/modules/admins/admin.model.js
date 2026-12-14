import mongoose from 'mongoose';
import { z } from 'zod';

const adminSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['super_admin', 'admin'], default: 'admin' },
    // Sirf role 'admin' ke liye; super_admin ko sab milta hai
    permissions: [String],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Admin = mongoose.model('Admin', adminSchema);

// bcrypt 72 byte ke aage dhyan nahi deta
export const adminPassword = z.string().min(8, 'Password must be at least 8 characters').max(72);

export const publicAdmin = ({ _id, name, email, role, permissions, isActive, createdAt }) => ({
  id: _id,
  name,
  email,
  role,
  permissions: [...permissions],
  isActive,
  createdAt,
});
