import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, apiBlob } from '../api/client.js';
import { BarList } from '../components/charts.jsx';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';
import { rupees } from '../format.js';

const isoDay = (date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const GROUPS = { model: 'Car model', city: 'City', owner: 'Owner', day: 'Date' };

export default function Reports() {
  const [by, setBy] = useState('model');
  const [from, setFrom] = useState(() => isoDay(new Date(Date.now() - 29 * 86_400_000)));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const params = new URLSearchParams({ by, from, to }).toString();
  const valid = Boolean(from && to && from <= to);
  const { data, error } = useQuery({
    queryKey: ['stats', 'report', params],
    queryFn: () => api(`/admin/stats/report?${params}`),
    enabled: valid,
  });
  const download = useMutation({
    mutationFn: async () => {
      const url = URL.createObjectURL(await apiBlob(`/admin/stats/report?${params}&format=csv`));
      const link = Object.assign(document.createElement('a'), { href: url, download: `tuggo-${by}-${from}-${to}.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const total = (key) => rupees(data?.reduce((sum, r) => sum + r[key], 0) ?? 0);

  return (
    <>
      <h1 className="text-2xl font-bold">Reports</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select aria-label="Group by" value={by} onChange={(e) => setBy(e.target.value)} className={inputClass}>
          {Object.entries(GROUPS).map(([key, text]) => <option key={key} value={key}>By {text.toLowerCase()}</option>)}
        </select>
        <input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
        <input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputClass} />
        <Button disabled={!valid || !data?.length || download.isPending} onClick={() => download.mutate()}>Export CSV</Button>
      </div>
      <div className="mt-2"><ErrorText error={error || download.error} /></div>

      {data?.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">No earnings in this date range.</p>}
      {data?.length > 0 && (
        <>
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 font-semibold">Commission by {GROUPS[by].toLowerCase()}</h2>
            <BarList format={rupees} data={data.slice(0, 31).map((r) => ({ key: r.label, value: r.commission }))} />
            {data.length > 31 && <p className="mt-2 text-xs text-slate-500">Chart shows the first 31; full list is in the table below.</p>}
          </section>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>{[GROUPS[by], 'Entries', 'Gross', 'Commission', 'Owner', 'Tax collected'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.map((r) => (
                  <tr key={r.label}>
                    <td className="px-4 py-2">{r.label}</td>
                    <td className="px-4">{r.entries}</td>
                    <td className="px-4">{rupees(r.gross)}</td>
                    <td className="px-4">{rupees(r.commission)}</td>
                    <td className="px-4">{rupees(r.owner)}</td>
                    <td className="px-4">{rupees(r.tax)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="px-4 py-2">Total</td>
                  <td className="px-4">{data.reduce((s, r) => s + r.entries, 0)}</td>
                  <td className="px-4">{total('gross')}</td>
                  <td className="px-4">{total('commission')}</td>
                  <td className="px-4">{total('owner')}</td>
                  <td className="px-4">{total('tax')}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
