import { KycDocument } from '../kyc/kyc.model.js';
import { User } from '../users/user.model.js';

// User ko car tabhi dikhti hai jab: approved, owner active + KYC valid, documents valid
export async function visibleCarFilter(validUntil = new Date()) {
  const verified = await KycDocument.distinct('userId', {
    type: 'id_proof',
    status: 'approved',
    $or: [{ expiry: null }, { expiry: { $gt: new Date() } }],
  });
  const owners = await User.distinct('_id', { _id: { $in: verified }, status: 'active', roles: 'owner' });
  return {
    status: 'approved',
    ownerId: { $in: owners },
    documents: { $not: { $elemMatch: { expiry: { $lt: validUntil } } } },
  };
}
