import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Store,
  Receipt,
  Settings,
  Users,
  PanelLeftClose,
  PanelLeftOpen,
  Crown,
  X
} from 'lucide-react';
import { useCurrentUser } from '../../lib/auth/CurrentUserContext';
import { ShelfArt } from '../ui/ShelfArt';

// To add a page: one line here, and its route in App.jsx.
const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'inventory', label: 'Inventory', icon: Package },
      { id: 'procurement', label: 'Procurement', icon: ShoppingCart },
      { id: 'sales', label: 'Sales & POS', icon: Store },
      { id: 'accounts', label: 'Accounts / Invoices', icon: Receipt },
    ]
  },
  {
    label: 'Manage',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'users', label: 'User Management', icon: Users },
      { id: 'owner', label: 'Owner console', icon: Crown, adminOnly: true },
    ]
  }
];

/** Three products on a shelf. */
function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="w-10 h-10 flex-shrink-0" aria-hidden="true">
      <rect width="40" height="40" rx="13" fill="#5546e0" />
      <rect x="9" y="16" width="6" height="12" rx="2" fill="#f2b35d" />
      <rect x="17" y="10" width="7" height="18" rx="2" fill="#fff" />
      <rect x="26" y="19" width="6" height="9" rx="3" fill="#b3a9fb" />
      <rect x="7" y="29" width="26" height="2.5" rx="1.25" fill="#fff" />
    </svg>
  );
}

export function Sidebar({ currentRoute, setCurrentRoute, isCollapsed, setIsCollapsed, isMobileOpen, setIsMobileOpen }) {
  const mini = isCollapsed && !isMobileOpen;
  const { role } = useCurrentUser();
  // The server decides who may read the Owner data; this only hides the menu item from other roles.
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.adminOnly || role === 'admin') }));

  // The light tab that opens into the page slides to the chosen item.
  const activeRef = useRef(null);
  const [tabTop, setTabTop] = useState(null);
  useLayoutEffect(() => {
    setTabTop(activeRef.current ? activeRef.current.offsetTop : null);
  }, [currentRoute, mini]);

  return (
    <>
      {isMobileOpen && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setIsMobileOpen(false)}
          className="md:hidden fixed inset-0 z-[35] bg-ink-900/50 backdrop-blur-[2px]"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col rounded-r-[32px] bg-ink-900 text-ink-300 transition-all duration-300 ${mini ? 'w-20' : 'w-64'} ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className={`flex items-center gap-3 h-24 flex-shrink-0 ${mini ? 'justify-center' : 'px-6'}`}>
          <Logo />
          {!mini && (
            <div className="flex-1 min-w-0 whitespace-nowrap">
              <span className="block text-xl font-extrabold tracking-tight leading-none text-white">AURA ERP</span>
              <span className="block mt-1 text-[13px] text-ink-300">Retail Operations</span>
            </div>
          )}
          <button type="button" onClick={() => setIsMobileOpen(false)} aria-label="Close menu" className="md:hidden p-1.5 -mr-2 rounded-full hover:text-white hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="no-scrollbar relative flex-1 overflow-y-auto overflow-x-hidden pl-3 pb-6">
          {tabTop !== null && (
            <span className="nav-tab absolute left-3 right-0 top-0 h-12 rounded-l-[24px] bg-page" style={{ transform: `translateY(${tabTop}px)` }} aria-hidden="true" />
          )}
          {groups.map((group, i) => (
            <nav key={group.label} aria-label={group.label}>
              <div className={`flex items-end h-9 pb-2 ${i ? 'mt-4' : ''}`}>
                {mini
                  ? i > 0 && <span className="w-8 ml-3 mb-1 border-t border-white/15" />
                  : <p className="px-4 text-[13px] leading-none text-ink-400">{group.label}</p>}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = currentRoute === item.id;
                return (
                  <button
                    key={item.id}
                    ref={isActive ? activeRef : undefined}
                    type="button"
                    onClick={() => {
                      setCurrentRoute(item.id);
                      setIsMobileOpen(false);
                    }}
                    title={mini ? item.label : undefined}
                    aria-label={mini ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group w-full h-12 flex items-center gap-3 pl-2 rounded-l-[24px] text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-400 transition-colors duration-200 ${
                      isActive ? 'relative text-ink-900 font-bold' : 'font-medium hover:text-white'
                    }`}
                  >
                    <span
                      className={`grid place-items-center w-9 h-9 flex-shrink-0 rounded-[14px] transition-colors duration-200 ${
                        isActive ? 'bg-gradient-to-br from-iris-500 to-iris-600 text-white' : 'group-hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    {!mini && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </nav>
          ))}
        </div>

        {!mini && <ShelfArt className="nav-art block flex-shrink-0 w-auto mx-6" />}
        <div className={`flex items-center h-16 flex-shrink-0 ${mini ? 'justify-center' : 'justify-between pl-6 pr-4'}`}>
          {!mini && <p className="text-[13px] text-ink-400">Version 2.4.0</p>}
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={mini ? 'Open the menu' : 'Make the menu smaller'}
            title={mini ? 'Open the menu' : 'Make the menu smaller'}
            className="hidden md:grid place-items-center w-9 h-9 rounded-[14px] hover:text-white hover:bg-white/10"
          >
            {mini ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <PanelLeftClose className="w-[18px] h-[18px]" />}
          </button>
        </div>
      </aside>
    </>
  );
}
