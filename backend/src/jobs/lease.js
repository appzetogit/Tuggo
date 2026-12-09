import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

// Kai API servers chalein to bhi ek job ek time par ek hi jagah chale
const leaseSchema = new mongoose.Schema(
  { _id: String, holder: String, until: Date },
  { versionKey: false },
);
export const JobLease = mongoose.model('JobLease', leaseSchema);

const ME = randomUUID();

// Lease mili to work chalta hai aur true; kisi aur ke paas hai to false.
// Server crash ho jaye to lease `ms` baad apne aap khul jati hai.
export async function withLease(name, ms, work) {
  const now = new Date();
  try {
    await JobLease.findOneAndUpdate(
      { _id: name, until: { $lte: now } },
      { holder: ME, until: new Date(now.getTime() + ms) },
      { upsert: true },
    );
  } catch (err) {
    if (err.code === 11000) return false; // abhi kisi aur ke paas
    throw err;
  }
  try {
    await work();
  } finally {
    await JobLease.updateOne({ _id: name, holder: ME }, { until: new Date(0) });
  }
  return true;
}
