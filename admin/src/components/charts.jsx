import { useState } from 'react';

// Ek series, ek axis. Hover/focus par value; table view caller deta hai
export function ColumnChart({ data, format, label }) {
  const [active, setActive] = useState(null);
  const max = Math.max(...data.map((d) => d.value), 1);
  const shown = active === null ? null : data[active];
  const short = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  return (
    <div role="group" aria-label={label}>
      <p className="h-5 text-sm text-slate-600">
        {shown ? `${short(shown.key)}: ${format(shown.value)}` : `Max ${format(Math.max(...data.map((d) => d.value), 0))}`}
      </p>
      <div className="mt-2 flex h-40 items-end gap-[2px] border-b border-t border-b-slate-300 border-t-slate-100">
        {data.map((d, i) => (
          <button
            key={d.key}
            type="button"
            aria-label={`${short(d.key)}: ${format(d.value)}`}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            className="flex h-full min-w-0 flex-1 items-end justify-center hover:bg-slate-100"
          >
            <span
              className="w-full max-w-6 rounded-t"
              style={{ height: d.value ? `max(2px, ${(d.value / max) * 100}%)` : 0, background: 'var(--chart)' }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500">
        <span>{short(data[0].key)}</span>
        <span>{short(data.at(-1).key)}</span>
      </div>
    </div>
  );
}

export function BarList({ data, format }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ul className="space-y-2">
      {data.map((d) => (
        <li key={d.key} title={`${d.key}: ${format(d.value)}`} className="grid grid-cols-[minmax(5rem,12rem)_minmax(3rem,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate">{d.key}</span>
          <span className="h-4">
            <span className="block h-full rounded-r" style={{ width: `${(d.value / max) * 100}%`, background: 'var(--chart)' }} />
          </span>
          <span className="text-right tabular-nums">{format(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}
