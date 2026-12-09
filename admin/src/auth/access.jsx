import { useAuth } from './AuthContext.jsx';

// Server ke can() jaisa; asli rok server par hai, ye sirf UI ke liye
export function can(admin, module, level = 'view') {
  if (admin.role === 'super_admin') return true;
  if (module === 'team') return false;
  return admin.permissions.includes(`${module}:${level}`) || (level === 'view' && admin.permissions.includes(`${module}:manage`));
}

// View-only admin ke liye andar ke saare button aur input band
export function Guard({ module, children }) {
  const { admin } = useAuth();
  return (
    <fieldset disabled={!can(admin, module, 'manage')} className="contents">
      {children}
    </fieldset>
  );
}
