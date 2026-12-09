import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api, apiBlob } from '../api/client.js';
import { dateTime, rupees } from '../format.js';
import { Badge, Button, ErrorText, inputClass } from './ui.jsx';

function Rows({ title, rows }) {
  return (
    <section>
      <h3 className="mb-1 font-semibold">{title}</h3>
      <dl className="divide-y divide-slate-100 text-sm">
        {rows.filter(Boolean).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Photo({ bookingId, photo }) {
  const open = useMutation({
    mutationFn: async () => URL.createObjectURL(await apiBlob(`/admin/bookings/${bookingId}/photos/${photo.id}`)),
  });
  return open.data ? (
    <img src={open.data} alt={`${photo.stage} photo`} className="h-24 rounded-lg border border-slate-200" />
  ) : (
    <Button variant="outline" onClick={() => open.mutate()}>{photo.stage} photo</Button>
  );
}

// Admin har charge ki amount badal ya 0 kar sakta hai
function Resolve({ booking, onSubmit, busy }) {
  const [amounts, setAmounts] = useState(() => booking.charges.map((c) => c.amount / 100));
  const [note, setNote] = useState('');
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h3 className="font-semibold">Set final charges</h3>
      {booking.charges.length === 0 && <p className="text-sm">No charges.</p>}
      {booking.charges.map((c, i) => (
        <label key={c._id} className="flex items-center justify-between gap-3 text-sm">
          <span className="capitalize">{c.type.replace('_', ' ')} <span className="text-slate-500">{c.note}</span></span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={amounts[i]}
            onChange={(e) => setAmounts(amounts.map((a, j) => (j === i ? e.target.value : a)))}
            className={`w-32 ${inputClass}`}
          />
        </label>
      ))}
      <input aria-label="Resolution note" placeholder="Note (required)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={`w-full ${inputClass}`} />
      <Button
        disabled={busy || !note.trim()}
        onClick={() =>
          onSubmit({
            note,
            charges: booking.charges.map((c, i) => ({ type: c.type, note: c.note, amount: Math.round(Number(amounts[i]) * 100) })),
          })
        }
      >
        Complete booking
      </Button>
    </div>
  );
}

function ForceReturn({ booking, onSubmit, busy }) {
  return (
    <form
      className="space-y-2 rounded-xl border border-slate-200 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const { odometer, fuelPercent, returnedAt, note } = e.target.elements;
        if (!window.confirm('Mark car as returned without OTP?')) return;
        onSubmit({
          odometer: Number(odometer.value),
          fuelPercent: Number(fuelPercent.value),
          returnedAt: new Date(returnedAt.value).toISOString(),
          note: note.value,
        });
      }}
    >
      <h3 className="font-semibold">Force return</h3>
      <p className="text-xs text-slate-500">Use this when the car has been returned, but OTP return could not be completed.</p>
      <input name="odometer" type="number" required min={booking.pickup.odometer} placeholder="Odometer (km)" aria-label="Odometer" className={`w-full ${inputClass}`} />
      <input name="fuelPercent" type="number" required min={0} max={100} placeholder="Fuel %" aria-label="Fuel percent" className={`w-full ${inputClass}`} />
      <input name="returnedAt" type="datetime-local" required aria-label="Return time" className={`w-full ${inputClass}`} />
      <input name="note" required minLength={3} maxLength={500} placeholder="Note" aria-label="Note" className={`w-full ${inputClass}`} />
      <Button type="submit" variant="outline" disabled={busy}>Mark returned</Button>
    </form>
  );
}

export default function BookingDrawer({ id, onClose }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [refundPercent, setRefundPercent] = useState(100);
  const { data: b, error } = useQuery({ queryKey: ['bookings', 'detail', id], queryFn: () => api(`/admin/bookings/${id}`) });
  const act = useMutation({
    mutationFn: ({ action, body }) => api(`/admin/bookings/${id}/${action}`, { method: 'POST', body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  });

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside role="dialog" aria-label="Booking detail" className="h-full w-full max-w-xl space-y-5 overflow-y-auto bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">{b ? `${b.car?.name} · ${b.car?.regNo}` : 'Loading…'}</h2>
            {b && <p className="text-xs text-slate-500">Booking ID {b.id}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <ErrorText error={error} />

        {b && (
          <>
            <Badge status={b.status} />
            <Rows
              title="Trip"
              rows={[
                ['User', `${b.user?.name || '—'} · ${b.user?.phone}`],
                ['Owner', `${b.owner?.name || '—'} · ${b.owner?.phone}`],
                ['Plan', `${b.plan} × ${b.qty}`],
                ['Start', dateTime(b.start)],
                ['End', dateTime(b.end)],
                b.pickup && ['Pickup', `${b.pickup.odometer} km · fuel ${b.pickup.fuelPercent}%`],
                b.dropoff && ['Return', `${b.dropoff.odometer} km · fuel ${b.dropoff.fuelPercent}%`],
              ]}
            />
            <Rows
              title="Pricing & payments"
              rows={[
                ['Rent', rupees(b.price.rent)],
                ['Tax', `${rupees(b.price.tax)} (${b.price.taxPercent}%)`],
                ['Deposit', rupees(b.price.deposit)],
                ['Paid', b.paidAt ? rupees(b.price.payableNow) : 'No'],
                ['Commission', `${b.commission.percent}% (${b.commission.source})`],
                ...b.charges.map((c, i) => [`Charge ${i + 1}: ${c.type.replace('_', ' ')}`, rupees(c.amount)]),
                ...b.dues.map((d) => [
                  `${d.kind === 'installment' ? 'Installment' : 'Remaining charges'} · ${dateTime(d.dueDate)}`,
                  `${rupees(d.amount)} · ${d.paidAt ? 'paid' : new Date(d.dueDate) <= new Date() ? 'OVERDUE' : 'upcoming'}`,
                ]),
                b.cancellation && ['Refunded to wallet', rupees(b.cancellation.refund)],
                b.settlement && ['Admin commission', rupees(b.settlement.commission)],
                b.settlement && ['Owner earning', rupees(b.settlement.ownerEarning)],
                b.settlement && ['Deposit refunded', rupees(b.settlement.depositRefund)],
                b.settlement && ['User balance due', rupees(b.settlement.balanceDue)],
              ]}
            />
            {b.issue && b.status === 'confirmed' && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Handover issue ({b.issue.by}): {b.issue.reason}. Set the refund % below and cancel (use 100% if it is the owner's fault).
              </p>
            )}
            {b.dispute && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Dispute: {b.dispute.reason}</p>}
            {b.cancellation && <p className="text-sm text-slate-600">Cancel ({b.cancellation.by}): {b.cancellation.reason}</p>}
            {b.photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {b.photos.map((p) => (
                  <Photo key={p.id} bookingId={id} photo={p} />
                ))}
              </div>
            )}
            {b.reviews?.length > 0 && (
              <section>
                <h3 className="mb-2 font-semibold">Reviews</h3>
                <ul className="space-y-2 text-sm">
                  {b.reviews.map((r) => (
                    <li key={r.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium capitalize">{r.authorRole} ({r.authorName}) · {r.rating} ★</span>
                        <Badge status={r.status} />
                      </div>
                      {r.comment && <p className="mt-1 text-slate-600">{r.comment}</p>}
                      {r.reply && <p className="mt-1 text-xs text-slate-500">Owner reply: {r.reply.text}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h3 className="mb-2 font-semibold">Timeline</h3>
              <ol className="space-y-2 border-l-2 border-indigo-100 pl-4 text-sm">
                {b.history.map((h) => (
                  <li key={`${h.status}-${h.at}`}>
                    <span className="font-medium capitalize">{h.status.replace('_', ' ')}</span>
                    <span className="text-slate-500"> · {h.by} · {dateTime(h.at)}</span>
                    {h.note && <p className="text-slate-500">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </section>

            <Guard module="bookings">
            {b.status === 'ongoing' && (
              <ForceReturn booking={b} busy={act.isPending} onSubmit={(body) => act.mutate({ action: 'force-return', body })} />
            )}
            {['disputed', 'returned'].includes(b.status) && (
              <Resolve booking={b} busy={act.isPending} onSubmit={(body) => act.mutate({ action: 'resolve', body })} />
            )}
            {['payment_pending', 'requested', 'confirmed'].includes(b.status) && (
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <input aria-label="Cancel reason" placeholder="Cancellation reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={`w-full ${inputClass}`} />
                <label className="flex items-center gap-2 text-sm">
                  Refund % (deposit is always refunded in full)
                  <input type="number" min={0} max={100} value={refundPercent} onChange={(e) => setRefundPercent(e.target.value)} className={`w-24 ${inputClass}`} />
                </label>
                <Button variant="danger" disabled={act.isPending || !reason.trim()} onClick={() => act.mutate({ action: 'cancel', body: { reason, refundPercent: Number(refundPercent) } })}>
                  Cancel booking
                </Button>
              </div>
            )}
            </Guard>
            <ErrorText error={act.error} />
          </>
        )}
      </aside>
    </div>
  );
}
