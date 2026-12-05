import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2 } from 'lucide-react';
import {
  Button, Card, Drawer, ErrorNote, Field, Notice, Table, inputClass,
} from '@/modules/procurement/components/ui';
import { trendsApi } from '../trendsApi';

/*
 * The calendar of local events the Trend Analyzer reads at the start of every
 * scan: Ganesh Chaturthi, Christmas, the village feast. Each one carries the
 * products people actually buy for it, which is what the engine matches
 * against the shelves.
 *
 * Adding, editing and deleting all happen in a drawer from the right. There
 * is no centre popup and no browser confirm box: deleting an event asks in
 * the same drawer, so the thing being deleted stays on screen while the
 * question is asked.
 */
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const EMPTY = { name: '', date: '', date_type: 'fixed', region: 'Goa', keywords: '' };

export function EventsCalendar({ showToast = () => {}, onChanged }) {
  const today = new Date();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);      // { original: {name,date}|null, values }
  const [doomed, setDoomed] = useState(null);  // the event waiting on a yes/no
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);

  const load = useCallback(async () => {
    try {
      setEvents((await trendsApi.events()).events || []);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const byDate = useMemo(() => {
    const map = {};
    events.forEach((e) => { (map[e.date] = map[e.date] || []).push(e); });
    return map;
  }, [events]);

  const first = new Date(cursor.y, cursor.m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const monthLabel = first.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const monthPrefix = iso(cursor.y, cursor.m, 1).slice(0, 7);
  const monthEvents = events.filter((e) => e.date.startsWith(monthPrefix));
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());

  const move = (delta) => setCursor(({ y, m }) => {
    const d = new Date(y, m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const openAdd = (date = '') => { setFormError(null); setForm({ original: null, values: { ...EMPTY, date } }); };
  const openEdit = (e) => {
    setFormError(null);
    setForm({
      original: { name: e.name, date: e.date },
      values: {
        name: e.name,
        date: e.date,
        date_type: e.date_type || 'fixed',
        region: e.region || 'Goa',
        keywords: e.keywords.map((k) => k.keyword).join(', '),
      },
    });
  };

  const save = async (ev) => {
    ev.preventDefault();
    const v = form.values;
    const keywords = v.keywords.split(',').map((k) => k.trim()).filter(Boolean).map((keyword) => ({ keyword }));
    if (v.name.trim().length < 2) return setFormError('Give the event a name.');
    if (!v.date) return setFormError('Pick a date.');
    if (!keywords.length) return setFormError('Add at least one product keyword, e.g. plum cake, chocolates.');

    setBusy(true); setFormError(null);
    const body = {
      name: v.name.trim(), date: v.date, date_type: v.date_type,
      region: v.region.trim() || 'Goa', keywords,
    };
    try {
      if (form.original) await trendsApi.updateEvent(form.original.name, form.original.date, body);
      else await trendsApi.addEvent(body);
      showToast(form.original ? 'Event updated' : 'Event added to the calendar');
      setForm(null);
      await load();
      onChanged?.();
    } catch (e) {
      setFormError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await trendsApi.deleteEvent(doomed.name, doomed.date);
      showToast('Event deleted');
      setDoomed(null);
      await load();
      onChanged?.();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const set = (patch) => setForm((f) => ({ ...f, values: { ...f.values, ...patch } }));

  return (
    <div className="space-y-5">
      <Card
        title={monthLabel}
        subtitle="The analyzer reads this calendar first on every scan."
        actions={(
          <>
            <Button onClick={() => move(-1)} aria-label="Previous month" className="!px-2.5">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button onClick={() => move(1)} aria-label="Next month" className="!px-2.5">
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button variant="primary" onClick={() => openAdd()}>
              <Plus className="w-4 h-4" /> Add event
            </Button>
          </>
        )}
      >
        <div className="px-5 pb-5">
          {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-ink-500 uppercase mb-1.5">
            {DAYS.map((d) => <div key={d}>{d}</div>)}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((day, i) => {
              if (!day) return <div key={`blank-${i}`} />;
              const key = iso(cursor.y, cursor.m, day);
              const list = byDate[key] || [];
              const isToday = key === todayIso;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => (list.length ? openEdit(list[0]) : openAdd(key))}
                  className={`min-h-[72px] rounded-[18px] p-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-iris-500 ${
                    isToday ? 'bg-iris-50 ring-1 ring-iris-300' : 'bg-ink-50 hover:bg-iris-50'
                  }`}
                >
                  <span className={`text-xs font-bold ${isToday ? 'text-iris-700' : 'text-ink-700'}`}>{day}</span>
                  {list.slice(0, 2).map((e) => (
                    <span
                      key={e.name}
                      className="block mt-1 truncate rounded-full bg-gradient-to-r from-iris-600 to-iris-500 text-white text-[10px] font-semibold px-2 py-0.5"
                    >
                      {e.name}
                    </span>
                  ))}
                  {list.length > 2 && <span className="block text-[10px] text-ink-500 mt-0.5">+{list.length - 2} more</span>}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-ink-500 mt-4">
            Events in the next 60 days are used. Within 21 days they count as a rising signal.
          </p>
        </div>
      </Card>

      <Card title={`Events in ${monthLabel}`} subtitle={`${monthEvents.length} on the calendar`}>
        {monthEvents.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-500">
            Nothing this month. Pick a day above, or use Add event.
          </p>
        ) : (
          <Table
            rows={monthEvents}
            rowKey={(e) => `${e.name}${e.date}`}
            columns={[
              {
                key: 'name',
                label: 'Event',
                render: (e) => (
                  <>
                    <span className="font-semibold text-ink-900">{e.name}</span>
                    {e.date_type === 'movable' && (
                      <span className="block text-xs text-ink-500">date varies each year</span>
                    )}
                  </>
                ),
              },
              { key: 'date', label: 'Date', render: (e) => <span className="text-ink-700">{e.date}</span> },
              { key: 'region', label: 'Region', render: (e) => <span className="text-ink-700">{e.region}</span> },
              {
                key: 'keywords',
                label: 'Products people buy',
                render: (e) => (
                  <span className="text-ink-600">{e.keywords.map((k) => k.keyword).join(', ')}</span>
                ),
              },
              {
                key: 'actions',
                label: '',
                align: 'right',
                render: (e) => (
                  <span className="inline-flex gap-2">
                    <Button onClick={() => openEdit(e)} aria-label={`Edit ${e.name}`} className="!px-2.5">
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="danger" onClick={() => setDoomed(e)} aria-label={`Delete ${e.name}`} className="!px-2.5">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </Card>

      <Drawer
        open={!!form}
        title={form?.original ? 'Edit event' : 'Add event'}
        subtitle="The analyzer matches these products against your shelves."
        onClose={() => setForm(null)}
        footer={(
          <>
            <Button onClick={() => setForm(null)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={save}>
              {busy ? 'Saving' : 'Save event'}
            </Button>
          </>
        )}
      >
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Field label="Event name" required>
              <input
                value={form.values.name}
                onChange={(e) => set({ name: e.target.value })}
                autoFocus
                className={inputClass}
                placeholder="e.g. Ganesh Chaturthi"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" required>
                <input
                  type="date"
                  value={form.values.date}
                  onChange={(e) => set({ date: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Region" hint="Where it is celebrated.">
                <input
                  value={form.values.region}
                  onChange={(e) => set({ region: e.target.value })}
                  className={inputClass}
                  placeholder="Goa or All India"
                />
              </Field>
            </div>

            <Field label="Does the date repeat?">
              <select
                value={form.values.date_type}
                onChange={(e) => set({ date_type: e.target.value })}
                className={inputClass}
              >
                <option value="fixed">Same date every year</option>
                <option value="movable">Date changes each year (check before adding)</option>
              </select>
            </Field>

            <Field
              label="Products people buy for it"
              required
              hint="Separate with commas: modak, sweets, flowers."
            >
              <input
                value={form.values.keywords}
                onChange={(e) => set({ keywords: e.target.value })}
                className={inputClass}
                placeholder="modak, sweets, flowers"
              />
            </Field>

            <Notice tone="amber">
              These keywords are your own judgement, not measured demand. The engine uses them to
              decide which shelves an event touches.
            </Notice>

            {formError && <ErrorNote>{formError}</ErrorNote>}

            {/* Enter in any field should save, same as the footer button. */}
            <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </Drawer>

      <Drawer
        open={!!doomed}
        title="Delete this event?"
        subtitle={doomed ? `${doomed.name} on ${doomed.date}` : undefined}
        onClose={() => setDoomed(null)}
        width="max-w-md"
        footer={(
          <>
            <Button onClick={() => setDoomed(null)}>Keep it</Button>
            <Button variant="danger" busy={busy} onClick={remove}>
              {busy ? 'Deleting' : 'Delete event'}
            </Button>
          </>
        )}
      >
        {doomed && (
          <div className="space-y-4">
            <Notice tone="amber">
              The analyzer will stop treating this date as a reason to stock up. Past scans that
              already used it keep their record.
            </Notice>
            <p className="text-sm text-ink-600">
              Products it covers: {doomed.keywords.map((k) => k.keyword).join(', ') || 'none'}
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
