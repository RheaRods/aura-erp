import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource-variable/archivo/wdth.css';
import '../procurement.css';
import { FileText, Trophy, ClipboardList, Truck, Building2, ShieldCheck } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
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

export function ProcurementPage() {
  // focusId: what the next tab should open with, e.g. the request to rank
  const [{ active, focusId }, setView] = useState({ active: TABS[0].id, focusId: null });
  const goTo = useCallback((tab, id = null) => setView({ active: tab, focusId: id }), []);
  const { profile } = useCurrentUser();
  const tabs = useRef(null);
  useEffect(() => { // the menu scrolls sideways on small screens
    const el = tabs.current?.querySelector('[aria-selected=true]');
    if (el) tabs.current.scrollTo({ left: el.offsetLeft - 60, behavior: 'smooth' });
  }, [active]);
  const { Component } = TABS.find(t => t.id === active);
  const locked = useLocked();

  return (
    <div className="procurement">
      {locked ? <AccessCodeForm /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
            <div ref={tabs} role="tablist" aria-label="Procurement" className="no-scrollbar relative flex max-w-full overflow-x-auto border border-slate-900 bg-white">
              {TABS.map(({ id, label, icon: Icon }) => {
                const selected = id === active;
                return (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={selected}
                    onClick={() => goTo(id)}
                    className={`lbl flex items-center gap-2 px-4 py-3 text-[13px] whitespace-nowrap border-r border-slate-900 last:border-r-0 -outline-offset-4 ${
                      selected ? 'bg-slate-900 text-white' : 'hover:bg-yellow-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-3 text-sm text-slate-600">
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
