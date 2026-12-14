import mongoose from 'mongoose';
import { Settings } from './settings.model.js';

const zoneSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    points: [{ _id: false, lat: { type: Number, required: true }, lng: { type: Number, required: true } }],
    defaultRadiusKm: { type: Number, required: true },
    maxRadiusKm: { type: Number, required: true },
  },
  { timestamps: true },
);

export const Zone = mongoose.model('Zone', zoneSchema);

// Ray casting: point polygon ke andar hai ya nahi
export function inPolygon({ lat, lng }, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (a.lat > lat !== b.lat > lat && lng < ((b.lng - a.lng) * (lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

// Zones overlap karein to sabse chhota (sabse specific) zone jeetta hai
const area = (points) =>
  Math.abs(points.reduce((sum, p, i) => sum + p.lng * points.at(i - 1).lat - points.at(i - 1).lng * p.lat, 0));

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

// Point jis zone ke andar hai uska radius, warna global
export async function radiusFor(point, requestedKm) {
  const [settings, zones] = await Promise.all([getSettings(), Zone.find()]);
  const zone = zones.filter((z) => inPolygon(point, z.points)).sort((a, b) => area(a.points) - area(b.points))[0];
  const rule = zone ?? settings;
  return {
    radiusKm: Math.min(requestedKm ?? rule.defaultRadiusKm, rule.maxRadiusKm),
    maxRadiusKm: rule.maxRadiusKm,
    zone: zone?.name ?? null,
    serviceable: Boolean(zone) || !settings.serviceOnlyInZones,
    bufferMinutes: settings.bookingBufferMinutes,
  };
}
