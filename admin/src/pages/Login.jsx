import { useMutation } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, ErrorText, inputClass } from '../components/ui.jsx';

export default function Login() {
  const { admin, login } = useAuth();
  const submit = useMutation({ mutationFn: ({ email, password }) => login(email, password) });

  if (admin) return <Navigate to="/" replace />;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate(Object.fromEntries(new FormData(e.target)));
        }}
      >
        <div>
          <h1 className="text-2xl font-bold text-indigo-600">Tuggo Admin</h1>
          <p className="text-sm text-slate-500">Sign in to your account</p>
        </div>
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" required autoComplete="username" className={`mt-1 w-full ${inputClass}`} />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input name="password" type="password" required autoComplete="current-password" className={`mt-1 w-full ${inputClass}`} />
        </label>
        <ErrorText error={submit.error} />
        <Button type="submit" className="w-full" disabled={submit.isPending}>
          {submit.isPending ? 'Logging in…' : 'Login'}
        </Button>
      </form>
    </div>
  );
}
