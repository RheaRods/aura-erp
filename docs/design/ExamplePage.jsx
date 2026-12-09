import React, { useState } from 'react';
import { CalendarDays, Plus, Receipt, TriangleAlert, Wallet } from 'lucide-react';
import { Button, Card, DetailList, Drawer, Field, Section, StatusBadge, inputClass } from '@/modules/procurement/components/ui';
import { Area, Bars, Board, FilterPills, Journey, PageHead, PanelButton, PanelFoot, PanelHead, Split, StatCard, StatRow, Tiles } from '@/modules/procurement/components/board';
import { inr, inrWhole, shortDate } from '@/modules/procurement/utils/format';

// Sample rows. A real page loads these from the backend.
const BILLS = [
  { id: 1, number: 'INV-101', supplier: 'Salcete Traders', amount: 12400, due: '2026-12-09', status: 'pending' },
  { id: 2, number: 'INV-102', supplier: 'Verna Foods', amount: 8650, due: '2026-12-12', status: 'approved' },
  { id: 3, number: 'INV-103', supplier: 'Goa Dairy', amount: 5200, due: '2026-12-15', status: 'rejected' },
];
const STEPS = ['Received', 'Checked', 'Approved', 'Paid'];
const STEP_AT = { pending: 1, approved: 2 };

export function BillsPage() {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const rows = BILLS.filter((b) => !status || b.status === status);
  const count = (s) => BILLS.filter((b) => !s || b.status === s).length;
  const bill = BILLS.find((b) => b.id === openId);

  return (
    // Keep the class name "procurement": it carries the font size, text colour and focus ring.
    <div className="procurement">
      <PageHead
        title="Bills"
        subtitle="What we owe, and what still needs a check."
        actions={<Button variant="primary" className="px-5 py-3" onClick={() => setAdding(true)}><Plus className="w-4 h-4" /> New bill</Button>}
      />

      <StatRow>
        <StatCard label="To pay" icon={Wallet} value={inrWhole(26250)} note="3 bills">
          <Area values={[8, 12, 9, 15, 18, 26]} label="Amount to pay over the last 6 weeks" />
        </StatCard>
        <StatCard label="Due this week" icon={CalendarDays} value={2} unit="bills">
          <Bars items={[{ label: 'Mo', value: 0 }, { label: 'Tu', value: 1 }, { label: 'We', value: 1 }, { label: 'Th', value: 0 }, { label: 'Fr', value: 0 }]} />
        </StatCard>
        <StatCard label="Checked" icon={Receipt} tone="green" value={2} unit="of 3">
          <Split parts={[{ label: 'Checked', value: 2, className: 'bg-iris-500' }, { label: 'Waiting', value: 1, className: 'bg-amber-400' }]} />
        </StatCard>
        <StatCard label="Problems" icon={TriangleAlert} tone="red" value={1} unit="bill" note="Rejected, ask the supplier" />
      </StatRow>

      <Board
        title="All bills"
        filters={<FilterPills label="Filter by status" value={status} onChange={setStatus} options={['', 'pending', 'approved', 'rejected'].map((s) => ({ value: s, label: s || 'All', count: count(s) }))} />}
        list={{ loading: false, error: null, offline: false }}
        rows={rows}
        rowKey={(b) => b.id}
        onOpen={(b) => setOpenId(b.id)}
        emptyTitle="No bills yet"
        emptyText="Add the first bill to see it here."
        row={(b) => ({ name: b.supplier, sub: `${b.number} · due ${shortDate(b.due)}`, value: inr(b.amount), badge: <StatusBadge dark status={b.status} /> })}
        detail={(b) => (
          <>
            <PanelHead over={<span className="font-semibold">{b.number}</span>} badges={<StatusBadge dark status={b.status} />} title={b.supplier} />
            <Tiles items={[['Amount', inr(b.amount)], ['Due', shortDate(b.due)]]} />
            {b.status !== 'rejected' && <Journey steps={STEPS} at={STEP_AT[b.status]} />}
            <PanelFoot text={b.status === 'pending' ? 'Next: check it against the order.' : 'Nothing to do now.'}>
              <PanelButton onClick={() => setOpenId(b.id)}>See details</PanelButton>
            </PanelFoot>
          </>
        )}
      />

      <div className="mt-5">
        <Card title="Notes" subtitle="A plain white card for anything else."><p className="px-5 pb-5 text-ink-600">Text goes here.</p></Card>
      </div>

      <Drawer open={Boolean(bill)} title={bill?.number} subtitle={bill && <StatusBadge status={bill.status} />} onClose={() => setOpenId(null)}>
        {bill && <Section title="Bill"><DetailList items={[['Supplier', bill.supplier], ['Amount', inr(bill.amount)], ['Due', shortDate(bill.due)]]} /></Section>}
      </Drawer>

      <Drawer
        open={adding}
        title="New bill"
        onClose={() => setAdding(false)}
        footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" onClick={() => setAdding(false)}>Save bill</Button></>}
      >
        <Section title="Bill"><Field label="Bill number" required><input className={inputClass} placeholder="INV-104" /></Field></Section>
      </Drawer>
    </div>
  );
}

export default BillsPage;
