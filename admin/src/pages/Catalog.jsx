import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';

const CATEGORIES = ['hatchback', 'sedan', 'suv', 'muv', 'luxury'];
const FUELS = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'];
const TRANSMISSIONS = ['manual', 'automatic'];

function Select({ name, label, options }) {
  return (
    <select name={name} aria-label={label} required defaultValue="" className={`capitalize ${inputClass}`}>
      <option value="" disabled>{label}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>{text}</option>
      ))}
    </select>
  );
}
const same = (values) => values.map((v) => [v, v]);

export default function Catalog() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['catalog'], queryFn: () => api('/admin/catalog') });
  const save = useMutation({
    mutationFn: ({ path, method = 'POST', body }) => api(`/admin/catalog/${path}`, { method, body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['catalog'] }),
  });

  const submit = (path) => (e) => {
    e.preventDefault();
    const form = e.target;
    save.mutate({ path, body: Object.fromEntries(new FormData(form)) }, { onSuccess: () => form.reset() });
  };
  const toggle = (path, item) =>
    save.mutate({ path: `${path}/${item._id}`, method: 'PATCH', body: { isActive: !item.isActive } });
  const brandName = (id) => data?.brands.find((b) => b._id === id)?.name;

  return (
    <>
      <h1 className="text-2xl font-bold">Brands & Models</h1>
      <p className="mt-1 text-sm text-slate-500">Owners choose their car from these models. Commission can also be set per model.</p>
      <div className="mt-2"><ErrorText error={error || save.error} /></div>

      <Guard module="catalog">
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Brands</h2>
        <form onSubmit={submit('brands')} className="mt-3 flex gap-2">
          <input name="name" required maxLength={60} placeholder="Brand name" aria-label="Brand name" className={inputClass} />
          <Button type="submit" disabled={save.isPending}>Add brand</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {data?.brands.map((b) => (
            <button
              key={b._id}
              type="button"
              title="Toggle active / inactive"
              onClick={() => toggle('brands', b)}
              className={`rounded-full border px-3 py-1 text-sm ${b.isActive ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-400 line-through'}`}
            >
              {b.name}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Models</h2>
        <form onSubmit={submit('models')} className="mt-3 flex flex-wrap gap-2">
          <Select name="brandId" label="Brand" options={(data?.brands ?? []).map((b) => [b._id, b.name])} />
          <input name="name" required maxLength={60} placeholder="Model name" aria-label="Model name" className={inputClass} />
          <Select name="category" label="Category" options={same(CATEGORIES)} />
          <Select name="fuel" label="Fuel" options={same(FUELS)} />
          <Select name="transmission" label="Transmission" options={same(TRANSMISSIONS)} />
          <input name="seats" type="number" min={2} max={14} required placeholder="Seats" aria-label="Seats" className={`w-24 ${inputClass}`} />
          <Button type="submit" disabled={save.isPending}>Add model</Button>
        </form>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                {['Model', 'Category', 'Fuel', 'Transmission', 'Seats', 'Status', ''].map((h) => (
                  <th key={h} className="px-2 py-2">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 capitalize">
              {data?.models.map((m) => (
                <tr key={m._id}>
                  <td className="px-2 py-2 font-medium">{brandName(m.brandId)} {m.name}</td>
                  <td className="px-2">{m.category}</td>
                  <td className="px-2">{m.fuel}</td>
                  <td className="px-2">{m.transmission}</td>
                  <td className="px-2">{m.seats}</td>
                  <td className="px-2"><Badge status={m.isActive ? 'active' : 'inactive'} /></td>
                  <td className="px-2 text-right">
                    <Button variant="outline" onClick={() => toggle('models', m)}>
                      {m.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data?.models.length === 0 && <p className="p-6 text-center text-slate-500">No models yet.</p>}
        </div>
      </section>
      </Guard>
    </>
  );
}
