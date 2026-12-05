import React, { useState } from 'react';
import { Sparkles, Package, Check, Pencil, EyeOff, X, ChevronDown } from 'lucide-react';
import { Button, Notice } from '@/modules/procurement/components/ui';
import { ScoreRing, DirectionChip, PriorityChip, StatusChip, EvidenceList, formatUtc } from './TrendUi';

/*
 * One suggestion, as a card.
 *
 * It covers both kinds the engine produces, because a person reviewing them
 * wants the same things in the same places either way: what it is, how
 * strongly it is trending and why, how urgent it is, and the four answers
 * they can give. The two kinds differ only in the figures that exist --
 * something already on the shelf has stock and days of cover; something new
 * has neither, so those tiles are simply absent rather than filled with
 * invented numbers.
 */
const ACTION_LABELS = { approve: 'Approved', reject: 'Not now', ignore: 'Never again', edit: 'Edited' };

function Tile({ label, value, hint }) {
  return (
    <div className="bg-ink-50 rounded-[16px] px-3 py-2.5 text-center">
      <p className="text-[11px] font-semibold text-ink-500 uppercase tracking-wide">{label}</p>
      <p className={`text-base font-bold mt-0.5 tabular-nums ${value == null ? 'text-ink-400' : 'text-ink-900'}`}>
        {value ?? 'needs you'}
      </p>
      {hint && <p className="text-[11px] text-ink-500 mt-0.5">{hint}</p>}
    </div>
  );
}

export function TrendCard({ item, onAction }) {
  const [open, setOpen] = useState(false);
  const isNew = item.kind === 'new';
  const pending = item.status === 'pending';
  const history = item.history || [];
  const last = history[history.length - 1];
  const name = item.name
    ? item.name.charAt(0).toUpperCase() + item.name.slice(1)
    : 'Unnamed suggestion';

  return (
    <article className="rise bg-white rounded-[26px] p-5 flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className={`inline-flex items-center gap-1 mb-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              isNew
                ? 'bg-iris-50 text-iris-700 border-iris-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {isNew ? <Sparkles className="w-3 h-3" /> : <Package className="w-3 h-3" />}
            {isNew ? 'New product' : 'Already on your shelves'}
          </span>
          <h3 className="font-bold text-ink-900 text-base leading-snug">{name}</h3>
          <p className="text-xs text-ink-500 mt-0.5">
            {isNew
              ? `${item.category || 'Uncategorised'} - not in your Item Master`
              : `Trending on: ${(item.keywords || []).join(', ') || 'no keyword recorded'}`}
          </p>
        </div>
        {pending ? <PriorityChip priority={item.priority} /> : <StatusChip status={item.status} />}
      </header>

      <div className="flex items-center gap-3">
        <ScoreRing score={item.score} />
        <div className="space-y-1">
          <DirectionChip direction={item.direction} />
          <p className="text-xs text-ink-500 capitalize">{item.confidence || 'low'} confidence</p>
        </div>
      </div>

      <div className={`grid gap-2 ${isNew ? 'grid-cols-1' : 'grid-cols-3'}`}>
        {!isNew && <Tile label="In stock" value={item.stock} />}
        {!isNew && (
          <Tile
            label="Days left"
            value={item.cover != null ? Math.round(item.cover) : null}
          />
        )}
        <Tile
          label={isNew ? 'Suggested trial' : 'Suggested order'}
          value={item.quantity != null ? `${item.quantity} u` : null}
          hint={
            item.aiQuantity != null && item.aiQuantity !== item.quantity
              ? `engine said ${item.aiQuantity}`
              : undefined
          }
        />
      </div>

      {item.quantity == null && pending && (
        <Notice tone="amber">
          Not enough history for a quantity. Put one in yourself to approve this.
        </Notice>
      )}

      {isNew && item.quantity != null && (
        <p className="text-[11px] text-ink-500">
          A small trial amount, not measured demand. Change it if you know better.
        </p>
      )}

      {!pending && last && (
        <div className="text-xs text-ink-600 bg-ink-50 rounded-[16px] px-3 py-2.5 space-y-0.5">
          <p>
            <span className="font-semibold text-ink-800">{ACTION_LABELS[last.action] || last.action}</span>
            {last.by ? ` by ${last.by}` : ''} {last.at ? `- ${formatUtc(last.at)}` : ''}
          </p>
          {item.decisionNote && <p>Note: {item.decisionNote}</p>}
          {item.status === 'approved' && (
            <p>Approving records your decision. Nothing is ordered and nothing reaches Item Master.</p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 text-xs font-semibold text-iris-600 hover:underline self-start"
      >
        {open ? 'Hide the reasoning' : 'Why this is trending'}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-3">
          {item.note && <p className="text-xs text-ink-600 leading-relaxed">{item.note}</p>}
          <div>
            <p className="text-xs font-semibold text-ink-500 uppercase mb-2">What it is based on</p>
            <EvidenceList items={item.evidence} />
          </div>
          {history.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-ink-500 uppercase mb-2">Decisions so far</p>
              <ul className="space-y-1">
                {history.map((h, i) => (
                  <li key={i} className="text-xs text-ink-600">
                    {formatUtc(h.at)} - {ACTION_LABELS[h.action] || h.action}
                    {h.by ? ` by ${h.by}` : ''}
                    {h.quantity_before !== h.quantity_after && (
                      <> - quantity {h.quantity_before ?? '--'} to {h.quantity_after}</>
                    )}
                    {h.note ? ` - "${h.note}"` : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {pending && (
        <footer className="flex flex-wrap gap-2 pt-3 border-t border-ink-100">
          <Button variant="primary" onClick={() => onAction('approve', item)}>
            <Check className="w-4 h-4" /> Approve
          </Button>
          <Button onClick={() => onAction('edit', item)}>
            <Pencil className="w-4 h-4" /> Change quantity
          </Button>
          <Button onClick={() => onAction('ignore', item)}>
            <EyeOff className="w-4 h-4" /> Never again
          </Button>
          <Button variant="danger" onClick={() => onAction('reject', item)}>
            <X className="w-4 h-4" /> Not now
          </Button>
        </footer>
      )}
    </article>
  );
}
