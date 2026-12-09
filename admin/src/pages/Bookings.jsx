import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import BookingDrawer from '../components/BookingDrawer.jsx';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';
import { dateTime, rupees } from '../format.js';

const STATUSES = ['payment_pending', 'requested', 'confirmed', 'ongoing', 'returned', 'disputed', 'completed', 'cancelled', 'rejected', 'expired'];

export default function Bookings() {
  const [query] = useSearchParams();
  const [status, setStatus] = useState(query.get('status') ?? '');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [attention, setAttention] = useState(query.get('attention') === 'true');
  const params = new URLSearchParams({ page, limit: 10, ...(status && { status }), ...(attention && { attention: 'true' }) }).toString();
  const { data, error, isPending } = useQuery({
    queryKey: ['bookings', 'list', params],
    queryFn: () => api(`/admin/bookings?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: 20_000,
  });
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Bookings</h1>
      <select aria-label="Status" className={`mt-4 ${inputClass}`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="">All status</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>{s.replace('_', ' ')}</option>
        ))}
      </select>
      <label className="ml-3 inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={attention} onChange={(e) => { setAttention(e.target.checked); setPage(1); }} />
        Needs attention only (late, no-show, dispute, overdue dues)
      </label>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {['Car', 'User', 'Trip', 'Rent', 'Status', ''].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <p className="font-medium">{b.car?.name}</p>
                  <p className="text-xs text-slate-500">{b.car?.regNo}</p>
                </td>
                <td className="px-4 py-3">{b.user?.name || b.user?.phone}</td>
                <td className="px-4 py-3 text-xs">
                  <p>{dateTime(b.start)}</p>
                  <p className="text-slate-500">{dateTime(b.end)}</p>
                </td>
                <td className="px-4 py-3">{rupees(b.price.rent)}</td>
                <td className="px-4 py-3"><Badge status={b.status} /></td>
                <td className="px-4 py-3 text-right">
                  <Button variant="outline" onClick={() => setSelected(b.id)}>View</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isPending && <p className="p-8 text-center text-slate-500">Loading…</p>}
        {data?.items.length === 0 && <p className="p-8 text-center text-slate-500">No bookings found.</p>}
        <div className="p-3"><ErrorText error={error} /></div>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} total · page {page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </span>
      </div>

      {selected && <BookingDrawer key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
