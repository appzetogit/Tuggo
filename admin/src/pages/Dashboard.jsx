import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client.js';
import { BarList, ColumnChart } from '../components/charts.jsx';
import { Button, ErrorText } from '../components/ui.jsx';
import { rupees } from '../format.js';
import { alertLinks } from '../alerts.js';

function Kpi({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function Dashboard() {
  const [table, setTable] = useState(false);
  const { data, error, isPending } = useQuery({
    queryKey: ['stats', 'dashboard'],
    queryFn: () => api('/admin/stats/dashboard'),
    refetchInterval: 30_000,
  });

  return (
    <>
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <div className="mt-2"><ErrorText error={error} /></div>
      {isPending && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />)}
        </div>
      )}
      {data && (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Admin commission" value={rupees(data.commission)} hint="Total revenue to date" />
            <Kpi label="Gross (GMV)" value={rupees(data.gross)} hint={`Trips & cancellation fees · tax collected ${rupees(data.tax)} (not included)`} />
            <Kpi label="Paid bookings" value={data.paidBookings} />
            <Kpi label="Live cars" value={data.activeCars} hint={`${data.owners} owners · ${data.users} users`} />
          </div>

          <h2 className="mt-6 font-semibold">Needs attention</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {alertLinks.filter(([key]) => key in data.pending).map(([key, label, to]) => (
              <Link key={key} to={to} className="rounded-xl border border-slate-200 bg-white p-3 hover:border-indigo-500">
                <p className="text-xl font-semibold">{data.pending[key]}</p>
                <p className="text-sm text-slate-500">{label}</p>
              </Link>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <h2 className="font-semibold">Last 30 days</h2>
            <Button variant="outline" onClick={() => setTable(!table)}>{table ? 'Chart view' : 'Table view'}</Button>
          </div>
          {table ? (
            <div className="mt-2 max-h-96 overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50"><tr><th className="px-4 py-2">Date</th><th>Paid bookings</th><th>Gross</th><th>Commission</th><th>New users</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[...data.trend].reverse().map((d) => (
                    <tr key={d.day}><td className="px-4 py-1.5">{d.day}</td><td>{d.bookings}</td><td>{rupees(d.gross)}</td><td>{rupees(d.commission)}</td><td>{d.signups}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-2 grid gap-4 xl:grid-cols-2">
              {[
                ['Paid bookings per day', 'bookings', (v) => `${v} booking(s)`],
                ['Commission per day', 'commission', rupees],
                ['Gross (GMV) per day', 'gross', rupees],
                ['New users per day', 'signups', (v) => `${v} user(s)`],
              ].map(([title, key, format]) => (
                <section key={key} className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="mb-1 text-sm font-medium">{title}</h3>
                  <ColumnChart label={title} format={format} data={data.trend.map((d) => ({ key: d.day, value: d[key] }))} />
                </section>
              ))}
            </div>
          )}

          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            {[
              ['Bookings by status', data.bookingStatus, String],
              ['Cars by status', data.carStatus, String],
              ['Top car models (commission)', data.topModels, rupees],
            ].map(([title, rows, format]) => (
              <section key={title} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-medium">{title}</h3>
                {rows.length ? (
                  <BarList format={format} data={rows.map((r) => ({ ...r, key: r.key.replaceAll('_', ' ') }))} />
                ) : (
                  <p className="text-sm text-slate-500">No data yet.</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
