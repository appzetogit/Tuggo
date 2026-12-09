import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api, apiBlob } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from './ui.jsx';

const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const date = (value) => new Date(value).toLocaleDateString('en-IN');

function useFileUrl(path) {
  const { data: blob } = useQuery({ queryKey: ['file', path], queryFn: () => apiBlob(path), staleTime: Infinity });
  const [url, setUrl] = useState();
  useEffect(() => {
    if (!blob) return undefined;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

function CarFile({ carId, file, label }) {
  const url = useFileUrl(`/admin/cars/${carId}/files/${file.id}`);
  if (!url) return <div className="h-24 animate-pulse rounded-lg bg-slate-100" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      {file.mime.startsWith('image/') ? (
        <img src={url} alt={label} className="h-24 w-full rounded-lg border border-slate-200 object-cover" />
      ) : (
        <span className="flex h-24 items-center justify-center rounded-lg border border-slate-200 text-sm text-indigo-600 underline">
          Open PDF
        </span>
      )}
    </a>
  );
}

export default function CarDrawer({ id, onClose }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const { data: car, error } = useQuery({ queryKey: ['cars', 'detail', id], queryFn: () => api(`/admin/cars/${id}`) });
  const act = useMutation({
    mutationFn: ({ action, body }) => api(`/admin/cars/${id}/${action}`, { method: 'POST', body }),
    onSuccess: () => setReason(''),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['cars'] }),
  });
  const review = (decision) =>
    act.mutate({ action: 'review', body: { decision, revision: car.revision, ...(decision === 'reject' && { reason }) } });

  const pending = car?.status === 'pending_approval';
  const canSuspend = ['approved', 'paused', 'pending_approval'].includes(car?.status);
  const [lng, lat] = car?.location?.coordinates ?? [];

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="Car detail"
        className="h-full w-full max-w-2xl space-y-5 overflow-y-auto bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">
              {car ? `${car.model?.brand} ${car.model?.name} · ${car.regNo}` : 'Loading…'}
            </h2>
            {car && (
              <p className="text-sm capitalize text-slate-500">
                {car.year} · {car.model?.category} · {car.model?.fuel} · {car.model?.transmission} · {car.model?.seats} seats
                {car.color && ` · ${car.color}`}
              </p>
            )}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <ErrorText error={error} />

        {car && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={car.status} />
              <Badge status={car.ownerKyc}>Owner KYC: {car.ownerKyc}</Badge>
              <span className="text-sm text-slate-600">
                {car.owner?.name || 'Owner'} · {car.owner?.phone}
              </span>
            </div>
            {car.reason && <p className="text-sm text-red-600">Reason: {car.reason}</p>}
            {car.missing.length > 0 && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Incomplete: {car.missing.join(', ')}</p>
            )}

            <section>
              <h3 className="mb-2 font-semibold">Photos</h3>
              <div className="grid grid-cols-3 gap-2">
                {car.photos.map((p, i) => (
                  <CarFile key={p.id} carId={id} file={p} label={`Photo ${i + 1}`} />
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2 font-semibold">Documents</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {car.documents.map((d) => (
                  <div key={d.id}>
                    <CarFile carId={id} file={d} label={d.type} />
                    <p className="mt-1 text-xs font-medium uppercase">{d.type}</p>
                    {d.expiry && (
                      <p className={`text-xs ${new Date(d.expiry) < new Date() ? 'text-red-600' : 'text-slate-500'}`}>
                        Expiry {date(d.expiry)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2 font-semibold">Pricing</h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(car.plans ?? {})
                    .filter(([, plan]) => plan?.price)
                    .map(([type, plan]) => (
                      <tr key={type}>
                        <td className="py-1.5 capitalize">{type}</td>
                        <td>{rupees(plan.price)}</td>
                        <td>{plan.kmLimit} km</td>
                        <td>min {plan.minUnits}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-slate-600">
                Deposit {rupees(car.deposit)} · Extra km {rupees(car.extraKmRate)}/km ·{' '}
                {car.instantBooking ? 'Instant booking' : 'Requires owner approval'}
              </p>
            </section>

            <section className="text-sm">
              <h3 className="mb-1 text-base font-semibold">
                Reviews{' '}
                <span className="text-sm font-normal text-slate-500">
                  {car.rating?.count ? `(${car.rating.average} ★ · ${car.rating.count})` : '(No reviews yet)'}
                </span>
              </h3>
              {car.reviews?.length > 0 && (
                <ul className="space-y-2">
                  {car.reviews.map((r) => (
                    <li key={r.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{r.authorName} · {r.rating} ★</span>
                        {r.status === 'hidden' && <Badge status="hidden" />}
                      </div>
                      {r.comment && <p className="mt-1 text-slate-600">{r.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="text-sm">
              <h3 className="mb-1 text-base font-semibold">Location</h3>
              <p>{car.address || '—'}</p>
              {lat !== undefined && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-600 underline"
                >
                  View on map ({lat}, {lng})
                </a>
              )}
            </section>

            <Guard module="cars">
            <div className="space-y-2 border-t border-slate-200 pt-4">
              {(pending || canSuspend) && (
                <input
                  aria-label="Reason"
                  placeholder="Reason (for rejection or suspension)"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className={`w-full ${inputClass}`}
                />
              )}
              <div className="flex flex-wrap gap-2">
                {pending && (
                  <>
                    <Button variant="success" disabled={act.isPending} onClick={() => review('approve')}>Approve</Button>
                    <Button variant="danger" disabled={act.isPending || !reason.trim()} onClick={() => review('reject')}>Reject</Button>
                  </>
                )}
                {canSuspend && (
                  <Button variant="outline" disabled={act.isPending || !reason.trim()} onClick={() => act.mutate({ action: 'suspend', body: { reason } })}>
                    Suspend
                  </Button>
                )}
                {car.status === 'suspended' && (
                  <Button variant="success" disabled={act.isPending} onClick={() => act.mutate({ action: 'activate' })}>Activate</Button>
                )}
              </div>
              <ErrorText error={act.error} />
            </div>
            </Guard>
          </>
        )}
      </aside>
    </div>
  );
}
