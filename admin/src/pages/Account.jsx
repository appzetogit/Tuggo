import { useMutation } from '@tanstack/react-query';
import { changePassword } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';

export default function Account() {
  const { admin } = useAuth();
  const save = useMutation({ mutationFn: changePassword });

  return (
    <>
      <h1 className="text-2xl font-bold">My account</h1>
      <p className="mt-1 text-sm text-slate-500">{admin.name} · {admin.email}</p>
      <form
        className="mt-4 max-w-sm space-y-3 rounded-xl border border-slate-200 bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.target;
          save.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() });
        }}
      >
        <h2 className="font-semibold">Change password</h2>
        <label className="block text-sm font-medium">
          Current password
          <input name="currentPassword" type="password" required autoComplete="current-password" className={`mt-1 w-full ${inputClass}`} />
        </label>
        <label className="block text-sm font-medium">
          New password (min 8 characters)
          <input name="newPassword" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={`mt-1 w-full ${inputClass}`} />
        </label>
        <Button type="submit" disabled={save.isPending}>Save</Button>
        {save.isSuccess && <span className="ml-3 text-sm text-emerald-600">Password updated</span>}
        <ErrorText error={save.error} />
      </form>
    </>
  );
}
