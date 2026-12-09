import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';
import { dateTime, rupees } from '../format.js';

function Adjust() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ phone: '', amount: '', reason: '' });
  // Ek hi request dobara jaye to server pehchan leta hai
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setRequestId(crypto.randomUUID());
  };
  const save = useMutation({
    mutationFn: () =>
      api('/admin/finance/adjust', { method: 'POST', body: { ...form, amount: Math.round(Number(form.amount) * 100), requestId } }),
    onSuccess: () => {
      setForm({ phone: '', amount: '', reason: '' });
      setRequestId(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
  });

  return (
    <form
      className="mt-4 rounded-xl border border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (window.confirm(`Adjust ${form.phone}'s wallet by ₹${form.amount}?`)) save.mutate();
      }}
    >
      <h2 className="font-semibold">Manual wallet adjustment</h2>
      <p className="text-xs text-slate-500">Positive amount credits, negative amount debits. Recorded in the audit log.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input required pattern="\d{10}" aria-label="User phone" placeholder="User phone" value={form.phone} onChange={set('phone')} className={inputClass} />
        <input required type="number" step="0.01" aria-label="Amount in rupees" placeholder="Amount (₹)" value={form.amount} onChange={set('amount')} className={`w-36 ${inputClass}`} />
        <input required minLength={3} maxLength={300} aria-label="Reason" placeholder="Reason" value={form.reason} onChange={set('reason')} className={`min-w-0 flex-1 ${inputClass}`} />
        <Button type="submit" disabled={save.isPending}>Apply</Button>
      </div>
      {save.data && <p className="mt-2 text-sm text-emerald-600">Done. New balance {rupees(save.data.balance)}</p>}
      <ErrorText error={save.error} />
    </form>
  );
}

const columns = {
  transactions: [
    ['Type', (t) => <span className="capitalize">{t.kind.replace('_', ' ')}</span>],
    ['Amount', (t) => <span className={t.amount < 0 ? 'text-red-600' : 'text-emerald-600'}>{rupees(t.amount)}</span>],
    ['Balance', (t) => rupees(t.balanceAfter)],
    ['Note', (t) => t.note || '—'],
  ],
  payments: [
    ['Purpose', (p) => <span className="capitalize">{p.purpose}</span>],
    ['Gateway amount', (p) => rupees(p.amount)],
    ['Order', (p) => <span className="text-xs">{p.gateway} · {p.orderId}</span>],
    ['Status', (p) => <Badge status={p.status === 'paid' ? 'approved' : 'pending'}>{p.status}</Badge>],
  ],
};

export default function Payments() {
  const [tab, setTab] = useState('transactions');
  const [phone, setPhone] = useState('');
  const [page, setPage] = useState(1);
  const filtered = /^\d{10}$/.test(phone);
  const params = new URLSearchParams({ page, ...(filtered && { phone }) }).toString();
  const summary = useQuery({ queryKey: ['finance', 'summary'], queryFn: () => api('/admin/finance/summary') });
  const { data, error } = useQuery({
    queryKey: ['finance', tab, params],
    queryFn: () => api(`/admin/finance/${tab}?${params}`),
    placeholderData: keepPreviousData,
  });
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Payments & Wallet</h1>
      <div className="mt-4 inline-block rounded-xl border border-slate-200 bg-white px-5 py-3">
        <p className="text-sm text-slate-500">Total balance in user wallets</p>
        <p className="text-2xl font-semibold">{summary.data ? rupees(summary.data.walletLiability) : '…'}</p>
      </div>
      <Guard module="payments">
        <Adjust />
      </Guard>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {[['transactions', 'Wallet ledger'], ['payments', 'Gateway payments']].map(([key, label]) => (
          <Button key={key} variant={tab === key ? 'primary' : 'outline'} onClick={() => { setTab(key); setPage(1); }}>{label}</Button>
        ))}
        <input aria-label="Filter by phone" placeholder="Filter by phone (10 digits)" value={phone} onChange={(e) => { setPhone(e.target.value.trim()); setPage(1); }} className={`ml-auto w-60 ${inputClass}`} />
      </div>
      {filtered && data?.balance !== null && data?.balance !== undefined && <p className="mt-2 text-sm">User wallet balance: {rupees(data.balance)}</p>}

      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {['Date', 'User', ...columns[tab].map(([h]) => h)].map((h) => (
                <th key={h} className="px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((row) => (
              <tr key={row._id}>
                <td className="px-4 py-3">{dateTime(row.createdAt)}</td>
                <td className="px-4 py-3">{row.userId?.name || row.userId?.phone}</td>
                {/* Tab badalte waqt purana data ek pal rehta hai */}
                {columns[tab].map(([h, render]) => (
                  <td key={h} className="px-4 py-3">{(tab === 'payments' ? row.purpose : row.kind) ? render(row) : null}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {data?.items.length === 0 && <p className="p-8 text-center text-slate-500">No records found.</p>}
        <div className="p-3"><ErrorText error={error} /></div>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} total · page {page} / {lastPage}</span>
        <span className="space-x-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </span>
      </div>
    </>
  );
}
