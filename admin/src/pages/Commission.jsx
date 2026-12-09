import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';
import { rupees } from '../format.js';

// Ek rate ki input line; khali rule matlab neeche wala rate lagta hai
function Rate({ label, value, placeholder, onSave, onRemove, busy }) {
  return (
    <Guard module="commission">
    <form
      className="flex items-center gap-2 py-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(Number(e.target.elements.percent.value));
      }}
    >
      <span className="min-w-0 flex-1 capitalize">{label}</span>
      <input name="percent" key={value ?? 'none'} defaultValue={value ?? ''} placeholder={placeholder} type="number" min={0} max={100} step="0.01" required aria-label={`${label} commission percent`} className={`w-24 ${inputClass}`} />
      <span>%</span>
      <Button type="submit" variant="outline" disabled={busy}>Save</Button>
      {onRemove ? <Button variant="outline" disabled={busy} onClick={onRemove}>Remove</Button> : <span className="w-[4.9rem]" />}
    </form>
    </Guard>
  );
}

export default function Commission() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['commission'], queryFn: () => api('/admin/commission') });
  const save = useMutation({
    mutationFn: ({ path, method = 'PUT', body }) => api(`/admin/commission${path}`, { method, body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['commission'] }),
  });
  const [amount, setAmount] = useState(10000);
  const [modelId, setModelId] = useState('');

  const find = (scope, key) => data.rules.find((r) => r.scope === scope && r.key === key);
  const rateProps = (scope, key) => {
    const rule = find(scope, key);
    return {
      value: rule?.percent,
      onSave: (percent) => save.mutate({ path: '/rules', body: { scope, key, percent } }),
      onRemove: rule && (() => save.mutate({ path: `/rules/${rule._id}`, method: 'DELETE' })),
      busy: save.isPending,
    };
  };
  const chosen = data?.models.find((m) => m.id === modelId) ?? data?.models[0];
  const cut = chosen ? Math.round((amount * 100 * chosen.percent) / 100) : 0;

  return (
    <>
      <h1 className="text-2xl font-bold">Commission</h1>
      <p className="mt-1 text-sm text-slate-500">Priority: model rate, then category rate, then global default. Changes apply to new bookings only.</p>
      <div className="mt-2"><ErrorText error={error || save.error} /></div>

      {data && (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div className="space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold">Global default</h2>
              <Rate label="All cars" value={data.defaultPercent} busy={save.isPending} onSave={(percent) => save.mutate({ path: '/default', body: { percent } })} />
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold">Category rate</h2>
              {data.categories.map((c) => (
                <Rate key={c} label={c} placeholder={String(data.defaultPercent)} {...rateProps('category', c)} />
              ))}
            </section>
          </div>
          <div className="space-y-4">
            <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm">
              <h2 className="text-base font-semibold">Preview calculator</h2>
              {chosen ? (
                <>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select aria-label="Car model" value={chosen.id} onChange={(e) => setModelId(e.target.value)} className={inputClass}>
                      {data.models.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                    <input aria-label="Rent in rupees" type="number" min={0} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={`w-32 ${inputClass}`} />
                  </div>
                  <p className="mt-3">
                    Rate <b>{chosen.percent}%</b> ({chosen.source}) · Admin <b>{rupees(cut)}</b> · Owner <b>{rupees(amount * 100 - cut)}</b>
                  </p>
                </>
              ) : (
                <p className="mt-2">Add a model in Brands & Models first.</p>
              )}
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold">Model rate</h2>
              {data.models.map((m) => (
                <Rate key={m.id} label={m.name} placeholder={String(m.percent)} {...rateProps('model', m.id)} />
              ))}
              {data.models.length === 0 && <p className="py-2 text-sm text-slate-500">No models found.</p>}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
