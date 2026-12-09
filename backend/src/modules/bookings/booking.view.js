import { Car } from '../cars/car.model.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { User } from '../users/user.model.js';
import { returnOtpValid } from './booking.service.js';

const CONTACT_VISIBLE = ['confirmed', 'ongoing', 'returned', 'disputed', 'completed'];

// Kisko kya dikhe: OTP sirf user ko, commission user ko nahi, contact confirm ke baad
export async function bookingView(booking, viewer) {
  const car = await Car.findById(booking.carId);
  const model = car && (await CarModel.findById(car.modelId).populate({ path: 'brandId', model: Brand }));
  const [user, owner] = await Promise.all([User.findById(booking.userId), User.findById(booking.ownerId)]);

  const { _id, __v, startOtp, endOtp, otpAttempts, commission, photos, ...rest } = booking.toObject();
  const open = viewer === 'admin' || CONTACT_VISIBLE.includes(booking.status);
  const person = (p) => p && { name: p.name, ...(open && { phone: p.phone }) };
  const [lng, lat] = car?.location?.coordinates ?? [];

  return {
    ...rest,
    id: _id,
    photos: photos.map((p) => ({ id: p._id, stage: p.stage, mime: p.mime })),
    car: car && {
      name: `${model?.brandId?.name} ${model?.name}`,
      ...((open || viewer === 'owner') && { regNo: car.regNo }),
      ...(open && { address: car.address, lat, lng }),
    },
    user: person(user),
    owner: person(owner),
    ...(viewer !== 'user' && { commission }),
    ...(viewer === 'user' && {
      startOtp: booking.status === 'confirmed' ? startOtp : undefined,
      endOtp: booking.status === 'ongoing' && returnOtpValid(booking) ? endOtp : undefined,
    }),
  };
}
