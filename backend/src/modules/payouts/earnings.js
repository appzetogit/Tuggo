import { getSettings } from '../settings/radius.js';
import { Earning } from './models.js';

function figures(booking, settings) {
  if (booking.status === 'completed' && booking.settlement) {
    const { commission, ownerEarning } = booking.settlement;
    return { type: 'trip', gross: commission + ownerEarning, commission, amount: ownerEarning };
  }
  // Cancellation fee me se tax nikal kar admin/owner me bantta hai
  const fee = booking.cancellation?.fee;
  if (!fee) return null;
  const { rent, tax = 0 } = booking.price;
  const gross = Math.round((fee * rent) / (rent + tax));
  const amount = Math.round((gross * settings.cancellationOwnerPercent) / 100);
  return { type: 'cancellation', gross, commission: gross - amount, amount };
}

export async function postEarning(booking, session) {
  const settings = await getSettings();
  const entry = figures(booking, settings);
  if (!entry) return;
  await Earning.updateOne(
    { bookingId: booking._id },
    {
      $setOnInsert: {
        ...entry,
        ownerId: booking.ownerId,
        availableAt: new Date(Date.now() + settings.payoutHoldDays * 86_400_000),
      },
    },
    { upsert: true, session },
  );
}
