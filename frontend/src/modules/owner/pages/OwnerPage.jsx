import React, { useEffect, useRef, useState } from 'react';
import '@fontsource-variable/urbanist';
import '@/modules/procurement/procurement.css';
import { LayoutDashboard, BarChart3, Package, Wallet, ScrollText, Users, Settings } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import { AssistantChat } from '@/components/ui/AssistantChat';
import DashboardPage from './DashboardPage';
import ReportsPage from './ReportsPage';
import ProductsPage from './ProductsPage';
import FinancePage from './FinancePage';
import AuditPage from './AuditPage';
import NotConnectedPage from './NotConnectedPage';

// The owner's console: one page in the ERP menu, with one tab per job (same pattern as Procurement and OCR).
// Users and Settings have no backend yet, so they say so instead of showing made-up data (see the module README).
const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'reports', label: 'Sales & Reports', icon: BarChart3 },
  { id: 'products', label: 'Products & Inventory', icon: Package },
  { id: 'finance', label: 'Finance & Payables', icon: Wallet },
  { id: 'audit', label: 'Audit & Activity', icon: ScrollText },
  { id: 'users', label: 'Manage Users', icon: Users },
  { id: 'settings', label: 'Shop Settings', icon: Settings },
];

/** Open a page of the main ERP (Procurement is its own page there, not a tab here). */
const openErpPage = (id) => window.dispatchEvent(new CustomEvent('aura:open-page', { detail: id }));

export function OwnerPage() {
  const { profile, user, role } = useCurrentUser();
  const [active, setActive] = useState(TABS[0].id);
  const tabs = useRef(null);
  useEffect(() => { // the menu scrolls sideways on small screens
    const el = tabs.current?.querySelector('[aria-selected=true]');
    if (el) tabs.current.scrollTo({ left: el.offsetLeft - 60, behavior: 'smooth' });
  }, [active]);

  // The menu already hides this page from other roles, and the server refuses them (403) anyway. This is the last guard.
  if (role !== 'admin') {
    return (
      <div className="rounded-[26px] bg-white p-8 max-w-md mx-auto text-center">
        <h1 className="text-2xl font-bold text-ink-900">Owner console</h1>
        <p className="text-sm text-ink-500 mt-2">This page is for the owner (admin) only.</p>
      </div>
    );
  }

  const go = (id) => (TABS.some((t) => t.id === id) ? setActive(id) : openErpPage(id));
  const name = user?.name || profile?.full_name || 'there';

  const pages = {
    dashboard: <DashboardPage user={{ name }} onNavigate={go} />,
    reports: <ReportsPage />,
    products: <ProductsPage />,
    finance: <FinancePage onNavigate={go} />,
    audit: <AuditPage />,
    users: <NotConnectedPage page="users" />,
    settings: <NotConnectedPage page="settings" />,
  };

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-[#f1f0fb] p-3 sm:p-5 md:p-6">
      <div ref={tabs} role="tablist" aria-label="Owner console" className="no-scrollbar relative flex gap-1 max-w-full overflow-x-auto rounded-full bg-ink-900 p-1.5 mb-7 w-fit">
        {TABS.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={selected}
              onClick={() => setActive(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${
                selected ? 'bg-gradient-to-r from-iris-600 to-iris-500 text-white' : 'text-ink-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {selected && <Icon className="w-4 h-4" />}
              {label}
            </button>
          );
        })}
      </div>
      <React.Fragment key={active}>{pages[active]}</React.Fragment>
      <AssistantChat name={name.split(' ')[0]} />
    </div>
  );
}

export default OwnerPage;
