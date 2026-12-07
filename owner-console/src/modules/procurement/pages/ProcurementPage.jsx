import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource-variable/urbanist';
import '../procurement.css';
import { FileText, Trophy, ClipboardList, Truck, Building2, ShieldCheck } from 'lucide-react';
import HealthChip from '../components/HealthChip';
import AccessCodeForm from '../components/AccessCodeForm';
import { useLocked } from '../api/accessCode';
import RequestsTab from './tabs/RequestsTab';
import VendorRankingTab from './tabs/VendorRankingTab';
import PurchaseOrdersTab from './tabs/PurchaseOrdersTab';
import DeliveriesReceiptsTab from './tabs/DeliveriesReceiptsTab';
import SuppliersTab from './tabs/SuppliersTab';
import ApprovalsAuditTab from './tabs/ApprovalsAuditTab';

// One job per screen, in flow order (PROCUREMENT_BRIEF.md).
const TABS = [
  { id: 'requests', label: 'Requests', icon: FileText, Component: RequestsTab },
  { id: 'ranking', label: 'Vendor Ranking', icon: Trophy, Component: VendorRankingTab },
  { id: 'orders', label: 'Purchase Orders', icon: ClipboardList, Component: PurchaseOrdersTab },
  { id: 'deliveries', label: 'Deliveries & Receipts', icon: Truck, Component: DeliveriesReceiptsTab },
  { id: 'suppliers', label: 'Suppliers', icon: Building2, Component: SuppliersTab },
  { id: 'approvals', label: 'Approvals & Audit', icon: ShieldCheck, Component: ApprovalsAuditTab },
];

export function ProcurementPage({ user, initialTab }) {
  // focusId: what the next tab should open with, e.g. the request to rank
  const [{ active, focusId }, setView] = useState({ active: TABS.some(t => t.id === initialTab) ? initialTab : TABS[0].id, focusId: null });
  const goTo = useCallback((tab, id = null) => setView({ active: tab, focusId: id }), []);
  const profile = user ? { full_name: user.name, role: user.role } : null; // Owner Console passes the signed-in user
  const tabs = useRef(null);
  useEffect(() => { // the menu scrolls sideways on small screens
    const el = tabs.current?.querySelector('[aria-selected=true]');
    if (el) tabs.current.scrollTo({ left: el.offsetLeft - 60, behavior: 'smooth' });
  }, [active]);
  const { Component } = TABS.find(t => t.id === active);
  const locked = useLocked();

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-[#f1f0fb] p-3 sm:p-5 md:p-6">
      {locked ? <AccessCodeForm /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
            <div ref={tabs} role="tablist" aria-label="Procurement" className="no-scrollbar relative flex gap-1 max-w-full overflow-x-auto rounded-full bg-ink-900 p-1.5">
              {TABS.map(({ id, label, icon: Icon }) => {
                const selected = id === active;
                return (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={selected}
                    onClick={() => goTo(id)}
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
            <div className="flex items-center gap-3 text-sm text-ink-500">
              {profile && <span>{profile.full_name || 'User'} · <span className="capitalize">{profile.role}</span></span>}
              <HealthChip />
            </div>
          </div>

          <div role="tabpanel">
            <Component key={active} goTo={goTo} focusId={focusId} />
          </div>
        </>
      )}
    </div>
  );
}

export default ProcurementPage;
