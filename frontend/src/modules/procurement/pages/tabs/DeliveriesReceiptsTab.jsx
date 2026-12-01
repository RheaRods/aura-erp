import React from 'react';
import { Truck } from 'lucide-react';
import EmptyTab from '../../components/EmptyTab';

export default function DeliveriesReceiptsTab() {
  return (
    <EmptyTab
      icon={Truck}
      title="Deliveries & Receipts"
      description="Delivery status, goods receipt and delivery review, and invoice matching."
      phase="Phase 5"
    />
  );
}
