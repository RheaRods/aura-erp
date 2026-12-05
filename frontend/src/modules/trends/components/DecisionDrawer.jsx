import React, { useState } from 'react';
import { Button, Drawer, Field, Notice, Section, inputClass } from '@/modules/procurement/components/ui';

/*
 * Approve, change the quantity, or say no. Opens from the right, like every
 * other form in the app.
 *
 * "Ignore" is the strong one: it also puts the product on the blocked list, so
 * the engine never suggests it again. Deleting the row would not do that,
 * because nothing would remember the answer.
 */
const TITLES = {
  approve: 'Approve this',
  edit: 'Change the quantity',
  ignore: 'Never suggest this again',
  reject: 'Say no, with a reason',
  blockCategory: 'Shut out a whole shelf',
};

export function DecisionDrawer({ open, mode, item, onClose, onConfirm }) {
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  React.useEffect(() => {
    if (open) { setQty(item?.quantity ?? ''); setNote(''); setError(null); setBusy(false); }
  }, [open, item]);

  if (!open || !item) return null;

  const needsQty = mode === 'approve' || mode === 'edit';
  const needsReason = mode === 'reject';
  const isCategory = mode === 'blockCategory';

  const confirm = async () => {
    if (needsQty && (!Number.isInteger(Number(qty)) || Number(qty) < 1)) {
      return setError('Give a whole number of 1 or more.');
    }
    if (needsReason && note.trim().length < 3) {
      return setError('Say briefly why, so the record makes sense later.');
    }
    if (isCategory && note.trim().length < 2) {
      return setError('Name the shelf, the way the engine labels it: Pet food, Tobacco, Beverages.');
    }
    setBusy(true); setError(null);
    try {
      await onConfirm({ quantity: needsQty ? Number(qty) : undefined, note: note.trim() || undefined });
      onClose();
    } catch (e) {
      setError(e.message || 'That did not save.');
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      title={TITLES[mode]}
      subtitle={<span className="capitalize">{item.name}</span>}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={mode === 'reject' ? 'danger' : 'primary'} busy={busy} onClick={confirm}>
            {mode === 'ignore' ? 'Block it' : mode === 'reject' ? 'Say no' : isCategory ? 'Block the shelf' : 'Save'}
          </Button>
        </>
      }
    >
      {isCategory && (
        <div className="mb-4">
          <Notice tone="amber">
            Every product the engine files under this shelf is dropped while it judges, including ones
            it has not thought of yet. Nothing already on your own shelves is touched. You can undo it here later.
          </Notice>
        </div>
      )}

      {mode === 'ignore' && (
        <div className="mb-4">
          <Notice tone="amber">
            This card goes away and the engine stops suggesting <span className="font-semibold capitalize">{item.name}</span> from
            now on. You can undo it later on the Blocked tab.
          </Notice>
        </div>
      )}

      <Section title={mode === 'reject' ? 'Your reason' : isCategory ? 'Which shelf' : 'Details'}>
        {needsQty && (
          <Field
            label="Quantity"
            required
            hint={item.aiQuantity != null ? `The agent suggested ${item.aiQuantity}. Your number is saved separately, so both stay on record.` : undefined}
          >
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} className={inputClass} autoFocus />
          </Field>
        )}

        <div className={needsQty ? 'mt-4' : ''}>
          <Field
            label={needsReason ? 'Why not' : isCategory ? 'Category name' : 'Note'}
            required={needsReason || isCategory}
            hint={isCategory
              ? 'Matched whole, so "Pet food" blocks pet food and nothing else.'
              : needsReason ? undefined : 'Optional.'}
          >
            <textarea
              rows={isCategory ? 1 : 3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
              placeholder={needsReason ? 'We already carry something similar.' : isCategory ? 'Pet food' : ''}
              autoFocus={!needsQty}
            />
          </Field>
        </div>

        {error && <p className="text-sm text-rose-600 mt-3">{error}</p>}
      </Section>

      {!isCategory && (
        <p className="text-[13px] text-ink-500 mt-4 px-1">
          Deciding here changes nothing in your stock. Nothing is ordered and no purchase order is drafted.
        </p>
      )}
    </Drawer>
  );
}

export default DecisionDrawer;
