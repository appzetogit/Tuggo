// Admin panel ke modules aur har module me kya-kya level mil sakta hai
export const MODULES = [
  { key: 'dashboard', label: 'Dashboard (revenue & metrics)', levels: ['view'] },
  { key: 'users', label: 'Users / Owners & KYC', levels: ['view', 'manage'] },
  { key: 'cars', label: 'Cars & approvals', levels: ['view', 'manage'] },
  { key: 'catalog', label: 'Brands & Models', levels: ['view', 'manage'] },
  { key: 'commission', label: 'Commission', levels: ['view', 'manage'] },
  { key: 'radius', label: 'Radius & Locations', levels: ['view', 'manage'] },
  { key: 'bookings', label: 'Bookings & disputes', levels: ['view', 'manage'] },
  { key: 'payments', label: 'Payments & Wallet', levels: ['view', 'manage'] },
  { key: 'payouts', label: 'Payouts', levels: ['view', 'manage'] },
  { key: 'reports', label: 'Reports', levels: ['view'] },
  { key: 'reviews', label: 'Reviews & Feedback', levels: ['view', 'manage'] },
  { key: 'settings', label: 'Booking rules (Settings)', levels: ['view', 'manage'] },
];

export const PERMISSIONS = MODULES.flatMap((m) => m.levels.map((level) => `${m.key}:${level}`));

export const isSuper = (admin) => admin.role === 'super_admin';

// manage me view shamil hai
export const can = (admin, module, level = 'view') =>
  isSuper(admin) ||
  admin.permissions.includes(`${module}:${level}`) ||
  (level === 'view' && admin.permissions.includes(`${module}:manage`));
