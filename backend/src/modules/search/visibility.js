import { Car } from '../cars/car.model.js';
import { KycDocument } from '../kyc/kyc.model.js';
import { User } from '../users/user.model.js';

// User ko car tabhi dikhti hai jab: approved, documents valid, aur owner active + ID KYC valid.
// Car wali shartein yahan; owner wali neeche (har car par lookup, sab owners ki list nahi).
export const visibleCarFilter = (validUntil = new Date()) => ({
  status: 'approved',
  documents: { $not: { $elemMatch: { expiry: { $lt: validUntil } } } },
});

const verifiedKyc = () => ({
  type: 'id_proof',
  status: 'approved',
  $or: [{ expiry: null }, { expiry: { $gt: new Date() } }],
});
const activeOwner = { status: 'active', roles: 'owner', ownerApproval: 'approved' };

// $geoNear ke baad lagane wale stages: owner active aur KYC verified wali cars hi bachti hain
export const visibleOwnerStages = () => [
  {
    $lookup: {
      from: User.collection.name, localField: 'ownerId', foreignField: '_id', as: '_owner',
      pipeline: [{ $match: activeOwner }, { $project: { _id: 1 } }],
    },
  },
  { $match: { '_owner.0': { $exists: true } } },
  {
    $lookup: {
      from: KycDocument.collection.name, localField: 'ownerId', foreignField: 'userId', as: '_kyc',
      pipeline: [{ $match: verifiedKyc() }, { $project: { _id: 1 } }],
    },
  },
  { $match: { '_kyc.0': { $exists: true } } },
  { $unset: ['_owner', '_kyc'] },
];

// Ek car: dikhne layak ho to car, warna null
export async function findVisibleCar(carId, validUntil) {
  const car = await Car.findOne({ ...visibleCarFilter(validUntil), _id: carId });
  if (!car) return null;
  const [owner, kyc] = await Promise.all([
    User.exists({ _id: car.ownerId, ...activeOwner }),
    KycDocument.exists({ userId: car.ownerId, ...verifiedKyc() }),
  ]);
  return owner && kyc ? car : null;
}
