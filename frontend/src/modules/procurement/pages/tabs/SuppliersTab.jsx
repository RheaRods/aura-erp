import React from 'react';
import { Building2 } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function SuppliersTab() {
  return (
    <EmptyTab
      icon={Building2}
      title="Suppliers"
      description="Distributors from the suppliers table with their performance history."
      phase="Phase 1"
    />
  );
}
