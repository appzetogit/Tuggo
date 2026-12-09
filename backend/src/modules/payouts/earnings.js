import { getSettings } from '../settings/radius.js';
import { Earning } from './models.js';

// User se booking par sach me liya gaya tax (monthly kiston ka tax bhi), paise me
export function taxCharged(booking) {
  const { tax = 0, installments = [], payableNow = 0, deposit = 0 } = booking.price ?? {};
  if (installments.length <= 1) return tax;
  const sum = (list) => list.reduce((total, i) => total + i.amount, 0);
  const firstTax = payableNow - deposit - installments[0].amount;
  const laterTax = sum(booking.dues.filter((d) => d.kind === 'installment')) - sum(installments.slice(1));
  return firstTax + laterTax;
}

function figures(booking, settings) {
  if (booking.status === 'completed' && booking.settlement) {
    const { commission, ownerEarning } = booking.settlement;
    return { type: 'trip', gross: commission + ownerEarning, commission, amount: ownerEarning, tax: taxCharged(booking) };
  }
  // Cancellation fee me se tax nikal kar admin/owner me bantta hai; tax alag record hota hai
  const fee = booking.cancellation?.fee;
  if (!fee) return null;
  const { rent, tax = 0 } = booking.price;
  const gross = Math.round((fee * rent) / (rent + tax));
  const amount = Math.round((gross * settings.cancellationOwnerPercent) / 100);
  return { type: 'cancellation', gross, commission: gross - amount, amount, tax: fee - gross };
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
