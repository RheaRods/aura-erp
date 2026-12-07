import React, { useEffect, useRef, useState } from 'react';
import ShelfArt from './ShelfArt';
import { DEMO } from './config';
import { useApi } from '../modules/procurement/hooks/useApi';
import procurementApi from '../modules/procurement/api/procurementApi';
import {
  LayoutDashboard, Users, Package, ShoppingCart, Wallet, BarChart3, Settings, ScrollText,
  ChevronLeft, ChevronRight, Boxes, Bell, User, LogOut, Menu, ChevronDown, MapPin, X,
} from 'lucide-react';

// Same look as the ERP's Sidebar / TopHeader (dark ink rail, light "tab" for the open page), with the admin's menu.
const GROUPS = [
  { label: 'Workspace', items: [
    { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', icon: LayoutDashboard },
    { id: 'reports', label: 'Sales & Reports', title: 'Sales & Reports', icon: BarChart3 },
    { id: 'products', label: 'Products & Inventory', title: 'Products & Inventory', icon: Package },
    { id: 'procurement', label: 'Procurement', title: 'Procurement & Purchase Orders', icon: ShoppingCart },
    { id: 'finance', label: 'Finance & Payables', title: 'Finance & Payables', icon: Wallet },
  ] },
  { label: 'Administration', items: [
    { id: 'users', label: 'Manage Users', title: 'User Management', icon: Users },
    { id: 'settings', label: 'Shop Settings', title: 'Shop Settings', icon: Settings },
    { id: 'audit', label: 'Audit & Activity Logs', title: 'Audit & Activity Logs', icon: ScrollText },
  ] },
];
export const ROUTES = GROUPS.flatMap((g) => g.items);

// Which console tabs each role may open. This is UX only: the SERVER and the DATABASE (RLS) enforce the real rules.
// A role not listed here (for example 'buyer') gets no access. Confirm what managers may see with the team.
export const ROLE_ROUTES = {
  admin: ROUTES.map((r) => r.id),
  manager: ['products', 'procurement'],
  // 'staff' (the team's users.role) and anything else: no access
};
export const routesFor = (role) => ROLE_ROUTES[role] || [];
export const ROLE_LABEL = { admin: 'Owner / Admin', manager: 'Manager' };

export function Sidebar({ route, onNavigate, isCollapsed, setIsCollapsed, isMobileOpen, setIsMobileOpen, allowed = ROUTES.map((r) => r.id) }) {
  return (
    <>
      {isMobileOpen && <div className="fixed inset-0 z-30 bg-ink-900/50 backdrop-blur-[2px] md:hidden" onClick={() => setIsMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex flex-col rounded-r-[32px] bg-ink-900 text-ink-300 transition-all duration-300 ${
        isCollapsed ? 'w-20' : 'w-64'} ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="flex h-20 items-center justify-between px-5">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex-shrink-0 rounded-2xl bg-gradient-to-br from-iris-600 to-iris-400 p-2.5 text-white"><Boxes className="h-5 w-5" /></div>
            {!isCollapsed && (
              <div className="leading-tight">
                <span className="block text-base font-bold tracking-wide text-white">AURA ADMIN</span>
                <span className="text-xs text-ink-400">Owner Console</span>
              </div>
            )}
          </div>
          <button onClick={() => setIsMobileOpen(false)} aria-label="Close menu" className="rounded-full p-1.5 text-ink-400 hover:bg-white/10 hover:text-white md:hidden"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto py-3 pl-3">
          {GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => allowed.includes(i.id)) })).filter((g) => g.items.length).map((g) => (
            <div key={g.label}>
              {!isCollapsed && <p className="mb-2 px-4 text-[11px] font-semibold uppercase tracking-wider text-ink-500">{g.label}</p>}
              <nav className="space-y-1">
                {g.items.map(({ id, label, icon: Icon }) => {
                  const on = route === id;
                  return (
                    <button key={id} onClick={() => { onNavigate(id); setIsMobileOpen(false); }}
                      title={isCollapsed ? label : undefined} aria-current={on ? 'page' : undefined}
                      className={`relative flex w-full items-center gap-3 px-4 py-3 text-sm font-semibold transition-colors ${
                        on ? 'nav-tab rounded-l-2xl bg-page text-ink-900' : 'rounded-2xl text-ink-300 hover:bg-white/10 hover:text-white'}`}>
                      <Icon className={`h-5 w-5 flex-shrink-0 ${on ? 'text-iris-600' : ''}`} />
                      {!isCollapsed && <span className="truncate">{label}</span>}
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {!isCollapsed && <ShelfArt className="nav-art mx-5 mb-3 hidden h-auto w-[calc(100%-2.5rem)] opacity-90 md:block" />}
        <div className="flex items-center justify-between gap-2 px-5 pb-5 text-xs text-ink-500">
          {!isCollapsed && <p className="min-w-0"><span className="block font-semibold text-ink-300">AURA Intelligent ERP</span>{DEMO ? 'Owner console · demo data' : 'Owner console · live data'}</p>}
          <button onClick={() => setIsCollapsed(!isCollapsed)} aria-label="Collapse sidebar"
            className="ml-auto hidden rounded-full p-1.5 text-ink-400 hover:bg-white/10 hover:text-white md:flex">
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>
    </>
  );
}

export function TopHeader({ route, setIsMobileOpen, onSignOut, user = { name: 'Rohan Mehta', email: 'owner@aurastore.in', role: 'admin' } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  // Real connection state: the procurement API's health check (never a hard-coded "Connected").
  const health = useApi((o) => procurementApi.health(o), [], { live: true });
  const conn = DEMO ? { dot: 'bg-amber-400', label: 'Demo data' }
    : health.loading && !health.data ? { dot: 'bg-ink-300', label: 'Checking…' }
    : health.offline ? { dot: 'bg-rose-500', label: 'Backend offline' }
    : health.error ? { dot: 'bg-amber-400', label: 'Backend error' }
    : { dot: 'bg-emerald-500', label: 'Connected' };
  const title = ROUTES.find((r) => r.id === route)?.title || 'Dashboard';
  const initials = (user.name || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-20 items-center justify-between bg-page/90 px-4 backdrop-blur md:px-8">
      <div className="flex items-center gap-3">
        <button onClick={() => setIsMobileOpen(true)} aria-label="Open menu" className="rounded-full bg-white p-2 text-ink-700 hover:text-ink-900 md:hidden"><Menu className="h-5 w-5" /></button>
        <h1 className="text-lg font-bold text-ink-900">{title}</h1>
      </div>

      <div className="flex items-center gap-3 md:gap-5">
        <div className="hidden items-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-ink-700 sm:flex">
          <MapPin className="h-3.5 w-3.5 text-iris-600" /><span>Aura Mart</span>
        </div>
        <div className="hidden items-center gap-2 text-xs font-semibold text-ink-600 lg:flex" role="status">
          <span className={`h-2 w-2 rounded-full ${conn.dot}`} /><span>{conn.label}</span>
        </div>
        <button aria-label="Notifications" className="relative rounded-full bg-white p-2.5 text-ink-600 hover:text-ink-900">
          <Bell className="h-5 w-5" /><span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
        </button>

        <div className="relative" ref={ref}>
          <button onClick={() => setOpen(!open)} className="flex items-center gap-3 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-iris-400" aria-haspopup="menu" aria-expanded={open}>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-iris-600 to-iris-400 text-sm font-bold text-white">{initials}</div>
            <div className="hidden text-left md:block">
              <span className="block text-sm font-semibold leading-tight text-ink-900">{user.name}</span>
              <span className="block text-xs text-ink-500">{ROLE_LABEL[user.role] || user.role}</span>
            </div>
            <ChevronDown className="hidden h-4 w-4 text-ink-400 md:block" />
          </button>
          {open && (
            <div role="menu" className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-3xl bg-white py-1 shadow-[0_18px_50px_-12px_rgba(40,34,110,0.35)]">
              <div className="border-b border-ink-100 px-4 py-3">
                <p className="text-sm font-semibold text-ink-900">{user.name}</p>
                <p className="text-xs text-ink-500">{user.email}</p>
              </div>
              <button className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-iris-50"><User className="h-4 w-4 text-ink-400" /> Profile</button>
              <div className="my-1 border-t border-ink-100" />
              <button onClick={() => { setOpen(false); onSignOut(); }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50">
                <LogOut className="h-4 w-4 text-rose-500" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
