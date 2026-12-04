import React from 'react';
import ApprovedFromTrends from '@/modules/trends/components/ApprovedFromTrends';

// Requests: for now this shows what the Trend Analyzer handed over (approved items -> draft order -> JSON export).
// Other request sources (manual requests, reorder signals) can be added below it later.
export default function RequestsTab() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Requests</h2>
        <p className="text-sm text-slate-500 mt-0.5">Approved items from the Trend Analyzer. Build a draft order and hand it to Procurement.</p>
      </div>
      <ApprovedFromTrends />
    </div>
  );
}
