import React from 'react';
import { ClipboardList } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function PurchaseOrdersTab() {
  return (
    <EmptyTab
      icon={ClipboardList}
      title="Purchase Orders"
      description="Draft POs, PO emails, vendor replies and fallback to the next vendor."
      phase="Phase 4"
    />
  );
}
