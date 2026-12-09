import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import RadiusMap from '../components/RadiusMap.jsx';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';

const NONE = [];
const START = { lat: 18.5204, lng: 73.8567 }; // Pune
const numbers = (form) =>
  Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, k === 'name' ? v : Number(v)]));

function Field({ label, ...props }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input required className={`mt-1 w-full ${inputClass}`} {...props} />
    </label>
  );
}
const kmProps = { type: 'number', min: 1, max: 500, step: 'any' };

export default function Radius() {
  const queryClient = useQueryClient();
  const [center, setCenter] = useState(START);
  const [radiusKm, setRadiusKm] = useState(10);

  const { data, error } = useQuery({ queryKey: ['radius'], queryFn: () => api('/admin/radius') });
  const preview = useQuery({
    queryKey: ['radius', 'preview', center.lat, center.lng, radiusKm],
    queryFn: () => api(`/admin/radius/preview?lat=${center.lat}&lng=${center.lng}&radiusKm=${radiusKm}`),
    placeholderData: keepPreviousData,
  });
  const save = useMutation({
    mutationFn: ({ path = '', method, body }) => api(`/admin/radius${path}`, { method, body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['radius'] }),
  });

  return (
    <>
      <h1 className="text-2xl font-bold">Radius & Locations</h1>
      <p className="mt-1 text-sm text-slate-500">Users only see cars within this distance (straight-line distance).</p>
      <div className="mt-2"><ErrorText error={error || save.error || preview.error} /></div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[20rem_1fr]">
        <Guard module="radius">
        <div className="space-y-4">
          {data && (
            <form
              key={`${data.defaultRadiusKm}-${data.maxRadiusKm}`}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate({ method: 'PUT', body: numbers(e.target) });
              }}
            >
              <h2 className="font-semibold">Global radius</h2>
              <Field label="Default (km)" name="defaultRadiusKm" defaultValue={data.defaultRadiusKm} {...kmProps} />
              <Field label="Maximum (km)" name="maxRadiusKm" defaultValue={data.maxRadiusKm} {...kmProps} />
              <Button type="submit" disabled={save.isPending}>Save</Button>
              {save.isSuccess && save.variables.method === 'PUT' && <span className="ml-3 text-sm text-emerald-600">Saved</span>}
            </form>
          )}

          <form
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.target;
              save.mutate(
                { path: '/cities', method: 'POST', body: { ...numbers(form), lat: center.lat, lng: center.lng } },
                { onSuccess: () => form.reset() },
              );
            }}
          >
            <h2 className="font-semibold">City override</h2>
            <p className="text-xs text-slate-500">Click on the map to pick the city center.</p>
            <Field label="City name" name="name" minLength={2} maxLength={60} />
            <Field label="City boundary (km)" name="coverKm" {...kmProps} />
            <Field label="Default radius (km)" name="defaultRadiusKm" {...kmProps} />
            <Field label="Max radius (km)" name="maxRadiusKm" {...kmProps} />
            <Button type="submit" disabled={save.isPending}>Add city</Button>
          </form>
        </div>
        </Guard>

        <div className="min-w-0 space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <label className="flex items-center gap-3 text-sm font-medium">
              Preview radius
              <input type="range" min={1} max={100} value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} className="flex-1 accent-indigo-600" />
              <span className="w-16 text-right">{radiusKm} km</span>
            </label>
            <p className="mt-1 text-sm text-slate-500">{preview.data?.length ?? '…'} car(s) visible to users in this area.</p>
          </div>
          <RadiusMap center={center} radiusKm={radiusKm} cars={preview.data ?? NONE} onPick={({ lat, lng }) => setCenter({ lat, lng })} />

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="font-semibold">Cities</h2>
            {data?.cities.length === 0 && <p className="mt-2 text-slate-500">No overrides; the global radius applies everywhere.</p>}
            <ul className="divide-y divide-slate-100">
              {data?.cities.map((city) => (
                <li key={city._id} className="flex flex-wrap items-center gap-3 py-2">
                  <button type="button" className="font-medium text-indigo-600" onClick={() => setCenter({ lat: city.lat, lng: city.lng })}>
                    {city.name}
                  </button>
                  <span className="text-slate-500">
                    boundary {city.coverKm} km · default {city.defaultRadiusKm} km · max {city.maxRadiusKm} km
                  </span>
                  <Guard module="radius"><Button variant="outline" className="ml-auto" onClick={() => window.confirm(`Remove override for ${city.name}?`) && save.mutate({ path: `/cities/${city._id}`, method: 'DELETE' })}>
                    Remove
                  </Button></Guard>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
