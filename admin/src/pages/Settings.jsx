import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';

const GROUPS = [
  ['Booking', [
    ['paymentHoldMinutes', 'Slot hold for payment (minutes)'],
    ['ownerResponseMinutes', 'Owner response window (minutes)'],
    ['bookingBufferMinutes', 'Buffer between bookings (minutes)'],
  ]],
  ['Tax', [['taxPercent', 'Tax on rent (%)']]],
  ['Cancellation', [
    ['freeCancelHours', 'Full refund: hours before start'],
    ['lateCancelHours', 'Partial refund window: hours before start'],
    ['lateCancelRefundPercent', 'Refund in partial window (%)'],
  ]],
  ['Payout & fee', [
    ['payoutHoldDays', 'Post-trip payout hold (days)'],
    ['cancellationOwnerPercent', 'Owner share of cancellation fee (%)'],
  ]],
  ['Return', [
    ['lateGraceMinutes', 'Late return grace period (minutes)'],
    ['lateFeeMultiplier', 'Late fee = hourly rate × multiplier'],
    ['returnReviewHours', 'Charges/dispute window (hours)'],
  ]],
];

export default function Settings() {
  const queryClient = useQueryClient();
  const { data, error, dataUpdatedAt } = useQuery({ queryKey: ['rules'], queryFn: () => api('/admin/rules') });
  const save = useMutation({
    mutationFn: (body) => api('/admin/rules', { method: 'PUT', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  return (
    <>
      <h1 className="text-2xl font-bold">Settings</h1>
      <p className="mt-1 text-sm text-slate-500">Changes apply only to new bookings.</p>
      <div className="mt-2"><ErrorText error={error} /></div>
      {data && (
        <Guard module="settings">
        <form
          key={dataUpdatedAt}
          className="mt-4 max-w-2xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const { elements } = e.target;
            const body = Object.fromEntries(GROUPS.flatMap(([, fields]) => fields.map(([k]) => [k, Number(elements[k].value)])));
            save.mutate({ ...body, commissionOnCharges: elements.commissionOnCharges.checked });
          }}
        >
          {GROUPS.map(([title, fields]) => (
            <fieldset key={title} className="rounded-xl border border-slate-200 bg-white p-4">
              <legend className="px-1 font-semibold">{title}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {fields.map(([name, label]) => (
                  <label key={name} className="block text-sm">
                    {label}
                    <input name={name} type="number" min={0} step="any" required defaultValue={data[name]} className={`mt-1 w-full ${inputClass}`} />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="commissionOnCharges" defaultChecked={data.commissionOnCharges} />
            Also apply commission on late fee / extra km / damage charges
          </label>
          <Button type="submit" disabled={save.isPending}>Save</Button>
          {save.isSuccess && <span className="ml-3 text-sm text-emerald-600">Saved</span>}
          <ErrorText error={save.error} />
        </form>
        </Guard>
      )}
    </>
  );
}
