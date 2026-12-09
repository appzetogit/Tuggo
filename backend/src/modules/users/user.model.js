import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true },
    roles: [{ type: String, enum: ['user', 'owner'] }],
    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    bank: { type: new mongoose.Schema({ accountName: String, accountNumber: String, ifsc: String }, { _id: false }) },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);

// Account number kabhi pura wapas nahi bheja jata
export const publicUser = ({ _id, phone, name, email, roles, status, bank, createdAt }) => ({
  id: _id,
  phone,
  name,
  email,
  roles,
  status,
  createdAt,
  bank: bank?.accountNumber
    ? { accountName: bank.accountName, ifsc: bank.ifsc, accountLast4: bank.accountNumber.slice(-4) }
    : null,
});
