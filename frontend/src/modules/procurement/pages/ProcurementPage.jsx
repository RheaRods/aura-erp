import React, { useState } from 'react';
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
  const [active, setActive] = useState(TABS[0].id);
  const { profile } = useCurrentUser();
  const { Component } = TABS.find(t => t.id === active);
  const locked = useLocked();
  if (locked) return <AccessCodeForm />;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 leading-tight">Procurement</h1>
          {profile && (
            <p className="text-sm text-slate-500 mt-0.5">
              {profile.full_name || 'User'} · <span className="capitalize">{profile.role}</span>
            </p>
          )}
        </div>
        <HealthChip />
      </div>

      <div role="tablist" className="flex gap-1.5 mb-5 overflow-x-auto pb-0.5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={selected}
              onClick={() => setActive(id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                selected
                  ? 'bg-slate-800 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        <Component />
      </div>
    </div>
  );
}

export default ProcurementPage;
