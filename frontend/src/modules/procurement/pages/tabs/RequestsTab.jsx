import React from 'react';
import { FileText } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function RequestsTab() {
  return (
    <EmptyTab
      icon={FileText}
      title="Requests"
      description="Reorder signals and manual procurement requests, with approval."
      phase="Phase 2"
    />
  );
}
