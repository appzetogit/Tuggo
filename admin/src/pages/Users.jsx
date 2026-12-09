import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import UserDrawer from '../components/UserDrawer.jsx';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';

export default function Users() {
  const [query] = useSearchParams();
  const [filters, setFilters] = useState({ role: '', status: '', pendingKyc: query.get('pendingKyc') ?? '', page: 1 });
  const [text, setText] = useState(query.get('search') ?? '');
  const [search, setSearch] = useState(query.get('search') ?? '');
  const [selected, setSelected] = useState(null);

  const setFilter = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(text.trim());
      setFilters((f) => ({ ...f, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const params = new URLSearchParams(
    Object.entries({ ...filters, search, limit: 10 }).filter(([, v]) => v !== ''),
  ).toString();
  const { data, error, isPending } = useQuery({
    queryKey: ['users', params],
    queryFn: () => api(`/admin/users?${params}`),
    placeholderData: keepPreviousData,
  });
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Users / Owners</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          aria-label="Search"
          placeholder="Search name, phone, email"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`w-64 ${inputClass}`}
        />
        <select aria-label="Role" className={inputClass} value={filters.role} onChange={(e) => setFilter({ role: e.target.value })}>
          <option value="">All roles</option>
          <option value="user">Users</option>
          <option value="owner">Owners</option>
        </select>
        <select aria-label="Status" className={inputClass} value={filters.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All status</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.pendingKyc === 'true'}
            onChange={(e) => setFilter({ pendingKyc: e.target.checked ? 'true' : '' })}
          />
          Pending KYC only
        </label>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {['Name', 'Phone', 'Roles & KYC', 'Status', 'Joined', ''].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{u.name || '—'}</td>
                <td className="px-4 py-3">{u.phone}</td>
                <td className="space-x-1 px-4 py-3">
                  {u.roles.map((role) => (
                    <Badge key={role} status={u.kyc[role]}>{role}: {u.kyc[role]}</Badge>
                  ))}
                </td>
                <td className="px-4 py-3"><Badge status={u.status} /></td>
                <td className="px-4 py-3">{new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="outline" onClick={() => setSelected(u.id)}>View</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isPending && <p className="p-8 text-center text-slate-500">Loading…</p>}
        {data?.items.length === 0 && <p className="p-8 text-center text-slate-500">No records found.</p>}
        <div className="p-3"><ErrorText error={error} /></div>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} total · page {filters.page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={filters.page <= 1} onClick={() => setFilter({ page: filters.page - 1 })}>Previous</Button>
          <Button variant="outline" disabled={filters.page >= lastPage} onClick={() => setFilter({ page: filters.page + 1 })}>Next</Button>
        </span>
      </div>

      {selected && <UserDrawer key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
