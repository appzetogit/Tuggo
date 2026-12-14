import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Guard } from '../auth/access.jsx';
import { api } from '../api/client.js';
import RadiusMap from '../components/RadiusMap.jsx';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';

const NONE = [];
const START = { lat: 18.5204, lng: 73.8567 }; // Pune
const NEW_ZONE = { id: null, name: '', defaultRadiusKm: '', maxRadiusKm: '', points: [] };

const middle = (points) => ({
  lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
  lng: points.reduce((sum, p) => sum + p.lng, 0) / points.length,
});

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
  const [draft, setDraft] = useState(null); // zone jo ban ya edit ho raha hai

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

  const zones = data?.zones ?? NONE;
  const otherZones = draft?.id ? zones.filter((z) => z._id !== draft.id) : zones;
  const patch = (changes) => setDraft((d) => d && { ...d, ...changes });

  const saveZone = (e) => {
    e.preventDefault();
    const { id, name, points } = draft;
    const body = { name, points, defaultRadiusKm: Number(draft.defaultRadiusKm), maxRadiusKm: Number(draft.maxRadiusKm) };
    save.mutate(
      { path: id ? `/zones/${id}` : '/zones', method: id ? 'PUT' : 'POST', body },
      { onSuccess: () => setDraft(null) },
    );
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Radius & Locations</h1>
      <p className="mt-1 text-sm text-slate-500">
        Users only see cars within the radius (straight-line distance). A zone can set its own radius for the area you draw.
      </p>
      <div className="mt-2"><ErrorText error={error || save.error || preview.error} /></div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[20rem_1fr]">
        <Guard module="radius">
        <div className="space-y-4">
          {data && (
            <form
              key={`${data.defaultRadiusKm}-${data.maxRadiusKm}-${data.serviceOnlyInZones}`}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.target);
                save.mutate({
                  method: 'PUT',
                  body: {
                    defaultRadiusKm: Number(form.get('defaultRadiusKm')),
                    maxRadiusKm: Number(form.get('maxRadiusKm')),
                    serviceOnlyInZones: form.has('serviceOnlyInZones'),
                  },
                });
              }}
            >
              <h2 className="font-semibold">Global radius</h2>
              <Field label="Default (km)" name="defaultRadiusKm" defaultValue={data.defaultRadiusKm} {...kmProps} />
              <Field label="Maximum (km)" name="maxRadiusKm" defaultValue={data.maxRadiusKm} {...kmProps} />
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="serviceOnlyInZones" defaultChecked={data.serviceOnlyInZones} className="mt-1" />
                Serve only inside zones (users outside every zone see no cars)
              </label>
              <Button type="submit" disabled={save.isPending}>Save</Button>
              {save.isSuccess && save.variables.method === 'PUT' && !save.variables.path && (
                <span className="ml-3 text-sm text-emerald-600">Saved</span>
              )}
            </form>
          )}

          {draft ? (
            <form className="space-y-3 rounded-xl border border-amber-300 bg-white p-4" onSubmit={saveZone}>
              <h2 className="font-semibold">{draft.id ? 'Edit zone' : 'New zone'}</h2>
              <p className="text-xs text-slate-500">
                Click the map to add corners, in order around the area. Drag a corner to adjust it. {draft.points.length} point(s).
              </p>
              <div className="flex gap-2">
                <Button variant="outline" disabled={!draft.points.length} onClick={() => patch({ points: draft.points.slice(0, -1) })}>
                  Undo point
                </Button>
                <Button variant="outline" disabled={!draft.points.length} onClick={() => patch({ points: [] })}>
                  Clear
                </Button>
              </div>
              <Field label="Zone name" value={draft.name} onChange={(e) => patch({ name: e.target.value })} minLength={2} maxLength={60} />
              <Field label="Default radius (km)" value={draft.defaultRadiusKm} onChange={(e) => patch({ defaultRadiusKm: e.target.value })} {...kmProps} />
              <Field label="Max radius (km)" value={draft.maxRadiusKm} onChange={(e) => patch({ maxRadiusKm: e.target.value })} {...kmProps} />
              <div className="flex gap-2">
                <Button type="submit" disabled={save.isPending || draft.points.length < 3}>Save zone</Button>
                <Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <Button onClick={() => setDraft(NEW_ZONE)}>+ Add zone</Button>
          )}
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
          <RadiusMap
            center={center}
            radiusKm={radiusKm}
            cars={preview.data ?? NONE}
            zones={otherZones}
            draft={draft?.points}
            onDraftChange={(points) => patch({ points })}
            onPick={(point) => (draft ? setDraft((d) => d && { ...d, points: [...d.points, point] }) : setCenter(point))}
          />

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="font-semibold">Zones ({zones.length})</h2>
            {data && zones.length === 0 && <p className="mt-2 text-slate-500">No zones yet; the global radius applies everywhere.</p>}
            <ul className="divide-y divide-slate-100">
              {zones.map((zone) => (
                <li key={zone._id} className="flex flex-wrap items-center gap-3 py-2">
                  <button type="button" className="font-medium text-indigo-600" onClick={() => setCenter(middle(zone.points))}>
                    {zone.name}
                  </button>
                  <span className="text-slate-500">
                    default {zone.defaultRadiusKm} km · max {zone.maxRadiusKm} km · {zone.points.length} corners
                  </span>
                  <Guard module="radius">
                    <Button
                      variant="outline"
                      className="ml-auto"
                      onClick={() => {
                        setCenter(middle(zone.points));
                        setDraft({ id: zone._id, name: zone.name, points: zone.points, defaultRadiusKm: zone.defaultRadiusKm, maxRadiusKm: zone.maxRadiusKm });
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => window.confirm(`Delete zone ${zone.name}?`) && save.mutate({ path: `/zones/${zone._id}`, method: 'DELETE' })}
                    >
                      Delete
                    </Button>
                  </Guard>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
