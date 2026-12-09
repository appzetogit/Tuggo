import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';
import { dateTime, rupees } from '../format.js';

function Card({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-3">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  );
}

function PendingActions({ payout, onAct, busy }) {
  const [utr, setUtr] = useState('');
  return (
    <div className="flex flex-wrap gap-2">
      <input aria-label="UTR number" placeholder="UTR number" value={utr} onChange={(e) => setUtr(e.target.value)} className={`w-40 ${inputClass}`} />
      <Button variant="success" disabled={busy || utr.trim().length < 8} onClick={() => onAct(`/${payout._id}/paid`, { utr })}>Mark paid</Button>
      <Button variant="outline" disabled={busy} onClick={() => window.confirm('Cancel this payout?') && onAct(`/${payout._id}/cancel`)}>Cancel</Button>
    </div>
  );
}

const Table = ({ head, children }) => (
  <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className="w-full text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
        <tr>{head.map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100">{children}</tbody>
    </table>
  </div>
);

export default function Payouts() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['payouts'], queryFn: () => api('/admin/payouts') });
  const act = useMutation({
    mutationFn: ({ path, body }) => api(`/admin/payouts${path}`, { method: 'POST', body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['payouts'] }),
  });
  const run = (path, body) => act.mutate({ path, body });
  const cell = 'px-4 py-3';

  return (
    <>
      <h1 className="text-2xl font-bold">Payouts</h1>
      <p className="mt-1 text-sm text-slate-500">Transfer via bank manually, then enter the UTR and mark as paid.</p>
      <div className="mt-2"><ErrorText error={error || act.error} /></div>
      {data && (
        <>
          <div className="mt-3 flex flex-wrap gap-3">
            <Card label="Admin commission (total)" value={rupees(data.commissionEarned)} />
            <Card label="Gross amount" value={rupees(data.gross)} />
          </div>

          <h2 className="mt-5 font-semibold">Owner earnings</h2>
          <Table head={['Owner', 'Available', 'On hold', 'Processing', 'Paid', '']}>
            {data.owners.map((o) => (
              <tr key={o.ownerId}>
                <td className={cell}>{o.name || o.phone}{!o.hasBank && <p className="text-xs text-red-600">No bank details</p>}</td>
                <td className={`${cell} font-medium`}>{rupees(o.available)}</td>
                <td className={cell}>{rupees(o.onHold)}</td>
                <td className={cell}>{rupees(o.processing)}</td>
                <td className={cell}>{rupees(o.paid)}</td>
                <td className={cell}>
                  <Guard module="payouts"><Button disabled={act.isPending || o.available <= 0 || !o.hasBank} onClick={() => run(`/owners/${o.ownerId}`)}>Create payout</Button></Guard>
                </td>
              </tr>
            ))}
          </Table>
          {data.owners.length === 0 && <p className="p-4 text-sm text-slate-500">No earnings yet.</p>}

          <h2 className="mt-5 font-semibold">Payout history</h2>
          <Table head={['Date', 'Owner', 'Bank', 'Amount', 'Status', 'UTR / Action']}>
            {data.payouts.map((p) => (
              <tr key={p._id}>
                <td className={cell}>{dateTime(p.createdAt)}</td>
                <td className={cell}>{p.ownerId?.name || p.ownerId?.phone}</td>
                <td className={`${cell} text-xs`}>{p.bank.accountName}<br />{p.bank.accountNumber}<br />{p.bank.ifsc}</td>
                <td className={`${cell} font-medium`}>{rupees(p.amount)}</td>
                <td className={cell}><Badge status={p.status === 'paid' ? 'approved' : p.status === 'pending' ? 'pending' : 'cancelled'}>{p.status}</Badge></td>
                <td className={cell}>{p.status === 'pending' ? <Guard module="payouts"><PendingActions payout={p} busy={act.isPending} onAct={run} /></Guard> : p.utr || '—'}</td>
              </tr>
            ))}
          </Table>
          {data.payouts.length === 0 && <p className="p-4 text-sm text-slate-500">No payouts created yet.</p>}
        </>
      )}
    </>
  );
}
