import { DOC_TYPES, MIN_PHOTOS, PLAN_TYPES } from './car.model.js';

// Submit aur approve dono isi list ko check karte hain
export function missingItems(car) {
  const missing = [];
  if (car.photos.length < MIN_PHOTOS) missing.push(`Kam se kam ${MIN_PHOTOS} photos`);
  for (const type of DOC_TYPES) {
    const doc = car.documents.find((d) => d.type === type);
    if (!doc) missing.push(`${type.toUpperCase()} document`);
    else if (doc.expiry && doc.expiry < new Date()) missing.push(`${type.toUpperCase()} expired hai`);
  }
  if (!car.location?.coordinates?.length) missing.push('Car location');
  if (!PLAN_TYPES.some((type) => car.plans?.[type]?.price > 0)) missing.push('Kam se kam ek rent plan');
  return missing;
}

// Photos, documents, model ya reg. number badalne par dobara approval
export function markForReview(car) {
  if (car.status === 'approved' || car.status === 'paused') {
    car.resumePaused = car.status === 'paused';
    car.status = 'draft';
  }
}

export const publicCar = (car) => {
  const json = car.toObject();
  const strip = ({ _id, fileName, ...rest }) => ({ id: _id, ...rest });
  return {
    ...json,
    id: json._id,
    _id: undefined,
    __v: undefined,
    photos: json.photos.map(strip),
    documents: json.documents.map(strip),
    missing: missingItems(car),
  };
};
