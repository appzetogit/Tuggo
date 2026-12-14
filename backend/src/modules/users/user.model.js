import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true },
    roles: [{ type: String, enum: ['user', 'owner'] }],
    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    // Sirf owner role ke liye matlab rakhta hai: admin approve kare tabhi cars live hoti hain
    ownerApproval: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    ownerRejectReason: String,
    bank: { type: new mongoose.Schema({ accountName: String, accountNumber: String, ifsc: String }, { _id: false }) },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);

// Account number kabhi pura wapas nahi bheja jata
export const publicUser = ({ _id, phone, name, email, roles, status, bank, createdAt, ownerApproval, ownerRejectReason }) => ({
  id: _id,
  phone,
  name,
  email,
  roles,
  status,
  createdAt,
  ...(roles.includes('owner') && { ownerApproval, ownerRejectReason: ownerRejectReason ?? null }),
  bank: bank?.accountNumber
    ? { accountName: bank.accountName, ifsc: bank.ifsc, accountLast4: bank.accountNumber.slice(-4) }
    : null,
});
