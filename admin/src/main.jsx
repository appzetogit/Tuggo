import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { can } from './auth/access.jsx';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import './index.css';
import AdminLayout from './layouts/AdminLayout.jsx';
import { pages } from './pages.js';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import Commission from './pages/Commission.jsx';
import Payouts from './pages/Payouts.jsx';
import Payments from './pages/Payments.jsx';
import Reports from './pages/Reports.jsx';
import Reviews from './pages/Reviews.jsx';
import Radius from './pages/Radius.jsx';
import Settings from './pages/Settings.jsx';
import Users from './pages/Users.jsx';
import OwnerApprovals from './pages/OwnerApprovals.jsx';
import Bookings from './pages/Bookings.jsx';
import Cars from './pages/Cars.jsx';
import Catalog from './pages/Catalog.jsx';
import Account from './pages/Account.jsx';
import Team from './pages/Team.jsx';

const queryClient = new QueryClient();
const screens = {
  '/': <Dashboard />,
  '/users': <Users />,
  '/owner-approvals': <OwnerApprovals />,
  '/car-approvals': <Cars key="queue" queue />,
  '/cars': <Cars key="all" />,
  '/catalog': <Catalog />,
  '/radius': <Radius />,
  '/bookings': <Bookings />,
  '/settings': <Settings />,
  '/payments': <Payments />,
  '/commission': <Commission />,
  '/payouts': <Payouts />,
  '/reports': <Reports />,
  '/reviews': <Reviews />,
  '/team': <Team />,
};

function Protected() {
  const { admin, loading } = useAuth();
  if (loading) return <p className="p-10 text-center text-slate-500">Loading…</p>;
  return admin ? <AdminLayout /> : <Navigate to="/login" replace />;
}

// Jis page ki permission nahi, wahan se pehle allowed page par
function AppRoutes() {
  const { admin } = useAuth();
  const allowed = admin ? pages.filter((p) => can(admin, p.module)) : pages;
  const fallback = allowed[0]?.path ?? '/account';
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        {allowed.map((p) => (
          <Route key={p.path} path={p.path} element={screens[p.path]} />
        ))}
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to={fallback} replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
