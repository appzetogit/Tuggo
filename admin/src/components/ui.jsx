const buttonStyles = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100',
};

export function Button({ variant = 'primary', className = '', ...props }) {
  return (
    <button
      type="button"
      className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
      {...props}
    />
  );
}

export const inputClass =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

const tones = {
  approved: 'bg-emerald-50 text-emerald-700',
  active: 'bg-emerald-50 text-emerald-700',
  pending: 'bg-amber-50 text-amber-700',
  rejected: 'bg-red-50 text-red-700',
  blocked: 'bg-red-50 text-red-700',
  expired: 'bg-red-50 text-red-700',
  missing: 'bg-slate-100 text-slate-600',
  draft: 'bg-slate-100 text-slate-600',
  paused: 'bg-slate-100 text-slate-600',
  pending_approval: 'bg-amber-50 text-amber-700',
  suspended: 'bg-red-50 text-red-700',
  inactive: 'bg-slate-100 text-slate-600',
  payment_pending: 'bg-slate-100 text-slate-600',
  requested: 'bg-amber-50 text-amber-700',
  confirmed: 'bg-indigo-50 text-indigo-700',
  ongoing: 'bg-sky-50 text-sky-700',
  returned: 'bg-amber-50 text-amber-700',
  disputed: 'bg-red-50 text-red-700',
  completed: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-slate-100 text-slate-600',
  published: 'bg-emerald-50 text-emerald-700',
  hidden: 'bg-slate-100 text-slate-600',
  new: 'bg-amber-50 text-amber-700',
  reviewed: 'bg-indigo-50 text-indigo-700',
  resolved: 'bg-emerald-50 text-emerald-700',
};

export function Badge({ status, children }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${tones[status]}`}>
      {children ?? status.replace('_', ' ')}
    </span>
  );
}

export function ErrorText({ error }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error.message}
    </p>
  ) : null;
}
