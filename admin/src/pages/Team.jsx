import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client.js';
import { Badge, Button, ErrorText, inputClass } from '../components/ui.jsx';

const LEVELS = { '': 'No access', view: 'View only', manage: 'View & manage' };
const levelOf = (permissions, key) =>
  permissions.includes(`${key}:manage`) ? 'manage' : permissions.includes(`${key}:view`) ? 'view' : '';

function Field({ label, ...props }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input required className={`mt-1 w-full ${inputClass}`} {...props} />
    </label>
  );
}

function AccessForm({ admin, modules, onClose }) {
  const queryClient = useQueryClient();
  const [permissions, setPermissions] = useState(admin?.permissions ?? []);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['team'] });
  const save = useMutation({
    mutationFn: (body) =>
      admin ? api(`/admin/team/${admin.id}`, { method: 'PATCH', body }) : api('/admin/team', { method: 'POST', body }),
    onSuccess: () => {
      refresh();
      onClose();
    },
  });
  const reset = useMutation({
    mutationFn: (password) => api(`/admin/team/${admin.id}/password`, { method: 'POST', body: { password } }),
  });

  const setLevel = (key, level) =>
    setPermissions([...permissions.filter((p) => !p.startsWith(`${key}:`)), ...(level ? [`${key}:${level}`] : [])]);
  const setAll = (level) =>
    setPermissions(level ? modules.map((m) => `${m.key}:${m.levels.includes(level) ? level : 'view'}`) : []);

  return (
    <section className="mt-4 max-w-3xl space-y-4 rounded-xl border border-indigo-200 bg-white p-4">
      <h2 className="font-semibold">{admin ? `Access for ${admin.name}` : 'New admin'}</h2>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ ...Object.fromEntries(new FormData(e.target)), permissions });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name" name="name" minLength={2} maxLength={60} defaultValue={admin?.name} />
          {!admin && <Field label="Email" name="email" type="email" autoComplete="off" />}
          {!admin && <Field label="Password (min 8 characters)" name="password" type="password" minLength={8} maxLength={72} autoComplete="new-password" />}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-sm font-semibold">Access</h3>
            <Button variant="outline" onClick={() => setAll('view')}>All view</Button>
            <Button variant="outline" onClick={() => setAll('manage')}>All manage</Button>
            <Button variant="outline" onClick={() => setAll('')}>Clear</Button>
          </div>
          <div className="mt-2 divide-y divide-slate-100">
            {modules.map((m) => (
              <label key={m.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                {m.label}
                <select value={levelOf(permissions, m.key)} onChange={(e) => setLevel(m.key, e.target.value)} className={`w-52 ${inputClass}`}>
                  {['', ...m.levels].map((level) => (
                    <option key={level} value={level}>{LEVELS[level]}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending}>{admin ? 'Save' : 'Create admin'}</Button>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
        </div>
        <ErrorText error={save.error} />
      </form>

      {admin && (
        <form
          className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.target;
            reset.mutate(form.elements.password.value, { onSuccess: () => form.reset() });
          }}
        >
          <Field label="Set new password" name="password" type="password" minLength={8} maxLength={72} autoComplete="new-password" />
          <Button type="submit" variant="outline" disabled={reset.isPending}>Reset password</Button>
          {reset.isSuccess && <span className="pb-2 text-sm text-emerald-600">Password updated; admin logged out</span>}
          <ErrorText error={reset.error} />
        </form>
      )}
    </section>
  );
}

export default function Team() {
  const queryClient = useQueryClient();
  // null = form band, 'new' = naya, warna admin id
  const [editing, setEditing] = useState(null);
  const { data, error } = useQuery({ queryKey: ['team'], queryFn: () => api('/admin/team') });
  const setActive = useMutation({
    mutationFn: ({ id, isActive }) => api(`/admin/team/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team'] }),
  });
  const selected = data?.items.find((a) => a.id === editing);
  const label = (admin) => {
    if (admin.role === 'super_admin') return 'Full access';
    const names = data.modules
      .filter((m) => levelOf(admin.permissions, m.key))
      .map((m) => `${m.key} (${levelOf(admin.permissions, m.key)})`);
    return names.join(', ') || 'No access';
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Team & Access</h1>
          <p className="mt-1 text-sm text-slate-500">Create admins and control who can view or manage each module.</p>
        </div>
        <Button onClick={() => setEditing('new')}>Add admin</Button>
      </div>
      <div className="mt-2"><ErrorText error={error || setActive.error} /></div>

      {data && (editing === 'new' || selected) && (
        <AccessForm key={editing} admin={selected} modules={data.modules} onClose={() => setEditing(null)} />
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Admin', 'Role', 'Access', 'Status', ''].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((admin) => (
              <tr key={admin.id}>
                <td className="px-4 py-3">
                  <p className="font-medium">{admin.name}</p>
                  <p className="text-xs text-slate-500">{admin.email}</p>
                </td>
                <td className="px-4 py-3 capitalize">{admin.role.replace('_', ' ')}</td>
                <td className="max-w-md px-4 py-3 text-slate-600">{label(admin)}</td>
                <td className="px-4 py-3"><Badge status={admin.isActive ? 'active' : 'inactive'} /></td>
                <td className="px-4 py-3">
                  {admin.role !== 'super_admin' && (
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" onClick={() => setEditing(admin.id)}>Edit access</Button>
                      <Button
                        variant="outline"
                        disabled={setActive.isPending}
                        onClick={() => {
                          if (admin.isActive && !window.confirm(`Deactivate ${admin.name}? They will be logged out.`)) return;
                          setActive.mutate({ id: admin.id, isActive: !admin.isActive });
                        }}
                      >
                        {admin.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
