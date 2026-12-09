import mongoose from 'mongoose';
import { Settings } from './settings.model.js';

const citySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    coverKm: { type: Number, required: true }, // city ki seema: center se kitni door tak
    defaultRadiusKm: { type: Number, required: true },
    maxRadiusKm: { type: Number, required: true },
  },
  { timestamps: true },
);

export const City = mongoose.model('City', citySchema);

export const getSettings = () =>
  Settings.findOneAndUpdate(
    { key: 'platform' },
    { $setOnInsert: { key: 'platform' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

// Point jis city ke andar hai (sabse nazdeeki center) uska radius, warna global
export async function radiusFor(point, requestedKm) {
  const [settings, cities] = await Promise.all([getSettings(), City.find()]);
  const city = cities
    .map((c) => ({ c, d: distanceKm(point, c) }))
    .filter(({ c, d }) => d <= c.coverKm)
    .sort((a, b) => a.d - b.d)[0]?.c;
  const rule = city ?? settings;
  return {
    radiusKm: Math.min(requestedKm ?? rule.defaultRadiusKm, rule.maxRadiusKm),
    maxRadiusKm: rule.maxRadiusKm,
    city: city?.name ?? null,
    bufferMinutes: settings.bookingBufferMinutes,
  };
}
