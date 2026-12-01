import React from 'react';
import { ShieldCheck } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function ApprovalsAuditTab() {
  return (
    <EmptyTab
      icon={ShieldCheck}
      title="Approvals & Audit"
      description="Pending approvals and the full decision trail from audit_log."
      phase="Phase 6"
    />
  );
}
