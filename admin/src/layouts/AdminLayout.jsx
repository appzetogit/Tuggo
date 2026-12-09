import { useQuery } from '@tanstack/react-query';
import { Bell, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { alertLinks } from '../alerts.js';
import { api } from '../api/client.js';
import { can } from '../auth/access.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { pages } from '../pages.js';

const wide = () => window.matchMedia('(min-width: 1024px)').matches;
const savedTheme = () => {
  try {
    return localStorage.getItem('tuggo-theme');
  } catch {
    return null;
  }
};
const iconButton = 'rounded-lg p-2 hover:bg-slate-100';

function Alerts() {
  const [open, setOpen] = useState(false);
  const { pathname, search } = useLocation();
  const { data } = useQuery({ queryKey: ['stats', 'alerts'], queryFn: () => api('/admin/stats/alerts'), refetchInterval: 30_000 });
  useEffect(() => setOpen(false), [pathname, search]);
  const items = alertLinks.filter(([key]) => data?.[key] > 0);
  const count = items.reduce((sum, [key]) => sum + data[key], 0);

  return (
    <div className="relative">
      <button type="button" aria-label={`Notifications: ${count}`} aria-expanded={open} onClick={() => setOpen(!open)} className={iconButton}>
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">{count}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          {items.length === 0 && <p className="p-2 text-slate-500">All clear.</p>}
          {items.map(([key, label, to]) => (
            <Link key={key} to={to} onClick={() => setOpen(false)} className="flex justify-between rounded-lg px-3 py-2 hover:bg-slate-100">
              <span>{label}</span>
              <b>{data[key]}</b>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminLayout() {
  const [open, setOpen] = useState(wide);
  const [dark, setDark] = useState(() => {
    const saved = savedTheme();
    return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const { admin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const toggleTheme = () => {
    setDark(!dark);
    try {
      localStorage.setItem('tuggo-theme', dark ? 'light' : 'dark');
    } catch {
      // storage band ho to sirf is session ke liye
    }
  };

  // Gaadi ka number (jaise MH12DE1234) ho to Cars, warna Users
  const search = (e) => {
    e.preventDefault();
    const text = e.target.elements.q.value.trim();
    if (!text) return;
    const isRegNo = /^[a-z]{2}[\s-]?\d{1,2}/i.test(text);
    if (!can(admin, isRegNo ? 'cars' : 'users')) return;
    navigate(`${isRegNo ? '/cars' : '/users'}?search=${encodeURIComponent(text)}`);
    e.target.reset();
  };

  return (
    <div className="flex min-h-screen">
      {open && (
        <>
          <div className="fixed inset-0 z-20 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)} />
          <aside className="fixed inset-y-0 left-0 z-30 w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-3 lg:static">
            <div className="px-3 py-3 text-lg font-bold text-indigo-600">Tuggo Admin</div>
            <nav className="space-y-1">
              {pages.filter((p) => can(admin, p.module)).map(({ path, title, icon: Icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === '/'}
                  onClick={() => !wide() && setOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
                    }`
                  }
                >
                  <Icon size={18} />
                  {title}
                </NavLink>
              ))}
            </nav>
          </aside>
        </>
      )}
      <div className="min-w-0 flex-1">
        <header className="flex h-14 items-center gap-2 border-b border-slate-200 bg-white px-4">
          <button type="button" aria-label="Toggle sidebar" onClick={() => setOpen(!open)} className={iconButton}>
            <Menu size={20} />
          </button>
          {(can(admin, 'users') || can(admin, 'cars')) && (
            <form onSubmit={search} role="search" className="flex min-w-0 max-w-sm flex-1 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input name="q" aria-label="Global search" placeholder="Phone, name, or car number" className="w-full bg-transparent text-sm outline-none" />
            </form>
          )}
          <div className="ml-auto flex items-center gap-1 text-sm">
            <Alerts />
            <button type="button" aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} className={iconButton}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link to="/account" title="My account" className={`text-slate-600 ${iconButton}`}>{admin.name}</Link>
            <button type="button" aria-label="Logout" onClick={logout} className={`flex items-center gap-1 ${iconButton}`}>
              <LogOut size={16} /> <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>
        <main className="p-4 sm:p-6">
          {/* URL ke filters badlein to page naye filters se khule */}
          <div key={location.pathname + location.search}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
