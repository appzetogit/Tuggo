import { ApiError } from '../../utils/ApiError.js';

export const MAX_UNITS = { hourly: 168, daily: 90, weekly: 12, monthly: 24, yearly: 3 };
const IST = 330 * 60_000;
const HOUR = 3_600_000;

// Calendar month IST me; 31 Jan + 1 month = Feb ka aakhri din
function addMonths(date, months) {
  const d = new Date(date.getTime() + IST);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return new Date(d.getTime() - IST);
}

export function endOf(plan, qty, start) {
  if (plan === 'monthly') return addMonths(start, qty);
  if (plan === 'yearly') return addMonths(start, qty * 12);
  const hours = { hourly: 1, daily: 24, weekly: 168 }[plan];
  return new Date(start.getTime() + qty * hours * HOUR);
}

// Monthly/yearly month-wise bill hote hain; bacha hua paisa aakhri kist me
function installments(plan, qty, start, rent) {
  if (plan !== 'monthly' && plan !== 'yearly') return [{ dueDate: start, amount: rent }];
  const count = plan === 'monthly' ? qty : qty * 12;
  const each = Math.floor(rent / count);
  return Array.from({ length: count }, (_, i) => ({
    dueDate: addMonths(start, i),
    amount: i === count - 1 ? rent - each * (count - 1) : each,
  }));
}

// Saari amounts paise me. Price hamesha yahin se, app se kabhi nahi.
export function quote(car, { plan, qty, start }) {
  const rate = car.plans?.[plan];
  if (!rate?.price) throw new ApiError(400, 'Is car par ye plan available nahi hai');
  if (qty < rate.minUnits) throw new ApiError(400, `Kam se kam ${rate.minUnits} unit book karni hogi`);
  if (qty > MAX_UNITS[plan]) throw new ApiError(400, `Maximum ${MAX_UNITS[plan]} unit`);
  const rent = rate.price * qty;
  const schedule = installments(plan, qty, start, rent);
  return {
    plan,
    qty,
    start,
    end: endOf(plan, qty, start),
    rate: rate.price,
    rent,
    kmLimit: rate.kmLimit * qty,
    extraKmRate: car.extraKmRate,
    deposit: car.deposit,
    total: rent + car.deposit,
    payableNow: schedule[0].amount + car.deposit,
    installments: schedule,
  };
}
