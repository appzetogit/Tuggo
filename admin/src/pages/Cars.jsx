import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import CarDrawer from '../components/CarDrawer.jsx';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';

const STATUSES = ['draft', 'pending_approval', 'approved', 'paused', 'rejected', 'suspended'];

export default function Cars({ queue = false }) {
  const [status, setStatus] = useState(queue ? 'pending_approval' : '');
  const [query] = useSearchParams();
  const [search, setSearch] = useState(query.get('search') ?? '');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const params = new URLSearchParams(
    Object.entries({ status, search: search.trim(), page, limit: 10 }).filter(([, v]) => v !== ''),
  ).toString();
  const { data, error, isPending } = useQuery({
    queryKey: ['cars', 'list', params],
    queryFn: () => api(`/admin/cars?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: queue ? 15_000 : false,
  });
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <h1 className="text-2xl font-bold">{queue ? 'Car Approvals' : 'Cars'}</h1>
      <div className="mt-4 flex flex-wrap gap-3">
        <input
          aria-label="Search registration number"
          placeholder="Search registration no."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className={`w-64 ${inputClass}`}
        />
        {!queue && (
          <select aria-label="Status" className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {['Car', 'Reg. no.', 'Owner', 'Status', queue ? 'Submitted' : 'Added', ''].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((car) => (
              <tr key={car.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{car.model?.brand} {car.model?.name}</td>
                <td className="px-4 py-3">{car.regNo}</td>
                <td className="px-4 py-3">{car.owner?.name || car.owner?.phone}</td>
                <td className="px-4 py-3"><Badge status={car.status} /></td>
                <td className="px-4 py-3">{new Date(queue ? car.submittedAt : car.createdAt).toLocaleDateString('en-IN')}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="outline" onClick={() => setSelected(car.id)}>{queue ? 'Review' : 'View'}</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isPending && <p className="p-8 text-center text-slate-500">Loading…</p>}
        {data?.items.length === 0 && (
          <p className="p-8 text-center text-slate-500">{queue ? 'No cars pending approval.' : 'No cars found.'}</p>
        )}
        <div className="p-3"><ErrorText error={error} /></div>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} total · page {page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </span>
      </div>

      {selected && <CarDrawer key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
