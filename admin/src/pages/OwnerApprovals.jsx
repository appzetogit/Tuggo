import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client.js';
import UserDrawer from '../components/UserDrawer.jsx';
import { Badge, Button, ErrorText } from '../components/ui.jsx';

const TABS = [['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']];

export default function OwnerApprovals() {
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const { data, error, isPending } = useQuery({
    queryKey: ['users', 'owners', tab, page],
    queryFn: () => api(`/admin/users?ownerApproval=${tab}&page=${page}&limit=10`),
    placeholderData: keepPreviousData,
  });
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Owner Approvals</h1>
      <p className="mt-1 text-sm text-slate-500">An owner’s cars stay hidden from users until the owner is approved.</p>
      <div className="mt-4 flex gap-2">
        {TABS.map(([value, label]) => (
          <Button key={value} variant={tab === value ? 'primary' : 'outline'} onClick={() => { setTab(value); setPage(1); }}>
            {label}
          </Button>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {['Name', 'Phone', 'KYC', 'Approval', 'Joined', ''].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{u.name || '—'}</td>
                <td className="px-4 py-3">{u.phone}</td>
                <td className="px-4 py-3"><Badge status={u.kyc.owner} /></td>
                <td className="px-4 py-3"><Badge status={u.ownerApproval} /></td>
                <td className="px-4 py-3">{new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="outline" onClick={() => setSelected(u.id)}>Review</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isPending && <p className="p-8 text-center text-slate-500">Loading…</p>}
        {data?.items.length === 0 && <p className="p-8 text-center text-slate-500">No {tab} owners.</p>}
        <div className="p-3"><ErrorText error={error} /></div>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} total · page {page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </span>
      </div>

      {selected && <UserDrawer key={selected} id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
