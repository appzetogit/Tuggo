import {
  BadgeCheck, CalendarCheck, Car, ChartColumn, LayoutDashboard, MapPin, UserCheck,
  Percent, Send, Settings, ShieldCheck, Star, Tags, Users, Wallet,
} from 'lucide-react';

// Sidebar aur routes dono isi list se bante hain
export const pages = [
  { path: '/', module: 'dashboard', title: 'Dashboard', icon: LayoutDashboard },
  { path: '/owner-approvals', module: 'users', title: 'Owner Approvals', icon: UserCheck },
  { path: '/car-approvals', module: 'cars', title: 'Car Approvals', icon: BadgeCheck },
  { path: '/cars', module: 'cars', title: 'Cars', icon: Car },
  { path: '/users', module: 'users', title: 'Users / Owners', icon: Users },
  { path: '/catalog', module: 'catalog', title: 'Brands & Models', icon: Tags },
  { path: '/commission', module: 'commission', title: 'Commission', icon: Percent },
  { path: '/radius', module: 'radius', title: 'Radius & Locations', icon: MapPin },
  { path: '/bookings', module: 'bookings', title: 'Bookings', icon: CalendarCheck },
  { path: '/payments', module: 'payments', title: 'Payments & Wallet', icon: Wallet },
  { path: '/payouts', module: 'payouts', title: 'Payouts', icon: Send },
  { path: '/reports', module: 'reports', title: 'Reports', icon: ChartColumn },
  { path: '/reviews', module: 'reviews', title: 'Reviews & Feedback', icon: Star },
  { path: '/settings', module: 'settings', title: 'Settings', icon: Settings },
  { path: '/team', module: 'team', title: 'Team & Access', icon: ShieldCheck },
];
