import React from 'react';
import { Trophy } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function VendorRankingTab() {
  return (
    <EmptyTab
      icon={Trophy}
      title="Vendor Ranking"
      description="Top 3 distributors with scores, red/green flags and rationale. The manager approves the list once."
      phase="Phase 3"
    />
  );
}
