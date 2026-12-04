import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Activity, BedDouble, CalendarClock, FlaskConical, LayoutDashboard, LogOut, Menu, Pill, ReceiptText, ScrollText, ShieldCheck, UserCog, Users, X } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { title } from '../lib/format';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: null, end: true },
  { to: '/patients', label: 'Patients', icon: Users, perm: 'patients:read' },
  { to: '/appointments', label: 'Appointments', icon: CalendarClock, perm: 'appointments:read' },
  { to: '/pharmacy', label: 'Pharmacy', icon: Pill, perm: 'pharmacy:read' },
  { to: '/lab', label: 'Laboratory', icon: FlaskConical, perm: 'lab:read' },
  { to: '/wards', label: 'Wards & Beds', icon: BedDouble, perm: 'wards:read' },
  { to: '/billing', label: 'Billing', icon: ReceiptText, perm: 'billing:read' },
  { to: '/users', label: 'Staff & Access', icon: UserCog, perm: 'users:manage' },
  { to: '/audit', label: 'Audit Log', icon: ScrollText, perm: 'audit:read' },
];

export default function Layout() {
  const { user, logout, can } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const items = NAV.filter((n) => !n.perm || can(n.perm));

  const sidebar = (
    <div className="flex h-full flex-col bg-ink-900 text-ink-200">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white"><Activity className="h-5 w-5" /></div>
        <div>
          <p className="text-base font-extrabold leading-none tracking-tight text-white">MediCore</p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-brand-300">Hospital System</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="Main">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-300 hover:bg-ink-800 hover:text-white'}`}>
            <Icon className="h-[18px] w-[18px]" />{label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-ink-800 p-3">
        <button onClick={() => { navigate('/profile'); setOpen(false); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-ink-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">{user.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="flex items-center gap-1 text-xs text-brand-300"><ShieldCheck className="h-3 w-3" />{title(user.role)}</p>
          </div>
        </button>
        <button onClick={logout} className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-400 hover:bg-ink-800 hover:text-white"><LogOut className="h-4 w-4" />Sign out</button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 shadow-xl">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-header sticky top-0 z-30 flex items-center justify-between border-b border-ink-100 bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen((o) => !o)} aria-label="Toggle navigation" className="rounded-lg p-1.5 text-ink-700 hover:bg-ink-100">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
          <span className="font-extrabold text-ink-900">MediCore HMS</span>
          <span className="w-8" />
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
