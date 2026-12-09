import { Car } from '../cars/car.model.js';
import { Brand, CarModel } from '../catalog/catalog.models.js';
import { User } from '../users/user.model.js';
import { returnOtpValid } from './booking.service.js';

const CONTACT_VISIBLE = ['confirmed', 'ongoing', 'returned', 'disputed', 'completed'];

const byId = (list) => new Map(list.map((d) => [String(d._id), d]));

// Poori list ke liye cars, models aur log ek-ek query me (har booking par alag nahi)
export async function bookingViews(bookings, viewer) {
  const cars = byId(await Car.find({ _id: { $in: bookings.map((b) => b.carId) } }).select('modelId regNo address location'));
  const [models, people] = await Promise.all([
    CarModel.find({ _id: { $in: [...cars.values()].map((c) => c.modelId) } }).populate({ path: 'brandId', model: Brand }),
    User.find({ _id: { $in: bookings.flatMap((b) => [b.userId, b.ownerId]) } }).select('name phone'),
  ]);
  const modelMap = byId(models);
  const peopleMap = byId(people);
  return bookings.map((booking) => {
    const car = cars.get(String(booking.carId));
    return render(booking, viewer, {
      car,
      model: car && modelMap.get(String(car.modelId)),
      user: peopleMap.get(String(booking.userId)),
      owner: peopleMap.get(String(booking.ownerId)),
    });
  });
}

export const bookingView = async (booking, viewer) => (await bookingViews([booking], viewer))[0];

// Kisko kya dikhe: OTP sirf user ko, commission user ko nahi, contact confirm ke baad
function render(booking, viewer, { car, model, user, owner }) {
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
