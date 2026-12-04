import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { trendsApi } from '../trendsApi';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const EMPTY = { name: '', date: '', date_type: 'fixed', region: 'Goa', keywords: '' };

/** Month calendar of events the Trend Analyzer reads on every scan. People can add, edit and delete events. */
export function EventsCalendar({ showToast = () => {}, onChanged }) {
  const today = new Date();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null); // { original: {name,date}|null, values }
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

  const move = (delta) => setCursor(({ y, m }) => { const d = new Date(y, m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

  const openAdd = (date = '') => { setFormError(null); setForm({ original: null, values: { ...EMPTY, date } }); };
  const openEdit = (e) => {
    setFormError(null);
    setForm({
      original: { name: e.name, date: e.date },
      values: { name: e.name, date: e.date, date_type: e.date_type || 'fixed', region: e.region || 'Goa', keywords: e.keywords.map((k) => k.keyword).join(', ') },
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
    const body = { name: v.name.trim(), date: v.date, date_type: v.date_type, region: v.region.trim() || 'Goa', keywords };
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

  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.name}" (${e.date}) from the calendar?`)) return;
    try {
      await trendsApi.deleteEvent(e.name, e.date);
      showToast('Event deleted');
      await load();
      onChanged?.();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <button onClick={() => move(-1)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
            <h3 className="font-bold text-slate-900 w-44 text-center">{monthLabel}</h3>
            <button onClick={() => move(1)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button onClick={() => openAdd()} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 shadow-sm">
            <Plus className="w-4 h-4" /> Add event
          </button>
        </div>

        {error && <p className="text-sm text-rose-600 mb-3">{error}</p>}

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 uppercase mb-1">
          {DAYS.map((d) => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, i) => {
            if (!day) return <div key={`b${i}`} />;
            const key = iso(cursor.y, cursor.m, day);
            const list = byDate[key] || [];
            return (
              <button
                key={key} onClick={() => (list.length ? openEdit(list[0]) : openAdd(key))}
                className={`min-h-[64px] rounded-xl border p-1.5 text-left transition-colors ${key === todayIso ? 'border-blue-400 bg-blue-50/40' : 'border-slate-100 hover:bg-slate-50'}`}
              >
                <span className="text-xs font-semibold text-slate-700">{day}</span>
                {list.slice(0, 2).map((e) => (
                  <span key={e.name} className="block mt-0.5 truncate rounded-md bg-blue-600 text-white text-[10px] font-medium px-1 py-0.5">{e.name}</span>
                ))}
                {list.length > 2 && <span className="text-[10px] text-slate-500">+{list.length - 2} more</span>}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 mt-3">The analyzer checks this calendar first on every scan. Events in the next 60 days are used; within 21 days they count as a rising signal.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <h3 className="font-bold text-slate-900 text-sm mb-3">Events in {monthLabel}</h3>
        {monthEvents.length === 0 ? <p className="text-sm text-slate-500">No events this month. Click a day or “Add event”.</p> : (
          <ul className="divide-y divide-slate-100">
            {monthEvents.map((e) => (
              <li key={`${e.name}${e.date}`} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{e.name} <span className="font-normal text-slate-500">· {e.date} · {e.region}{e.date_type === 'movable' ? ' · date varies each year' : ''}</span></p>
                  <p className="text-xs text-slate-500 mt-0.5">Products: {e.keywords.map((k) => k.keyword).join(', ')}</p>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openEdit(e)} className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50" title="Edit"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => remove(e)} className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50" title="Delete"><Trash2 className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {form && (
        <Modal isOpen onClose={() => setForm(null)} title={form.original ? 'Edit event' : 'Add event'}>
          <form onSubmit={save} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Event name</label>
              <input value={form.values.name} onChange={(e) => setForm({ ...form, values: { ...form.values, name: e.target.value } })} autoFocus
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. Ganesh Chaturthi" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Date</label>
                <input type="date" value={form.values.date} onChange={(e) => setForm({ ...form, values: { ...form.values, date: e.target.value } })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Region</label>
                <input value={form.values.region} onChange={(e) => setForm({ ...form, values: { ...form.values, region: e.target.value } })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Goa or All India" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Date repeats?</label>
              <select value={form.values.date_type} onChange={(e) => setForm({ ...form, values: { ...form.values, date_type: e.target.value } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="fixed">Same date every year</option>
                <option value="movable">Date changes each year (check before adding)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Products people buy for it</label>
              <input value={form.values.keywords} onChange={(e) => setForm({ ...form, values: { ...form.values, keywords: e.target.value } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="separate with commas: modak, sweets, flowers" />
              <p className="text-xs text-slate-500 mt-1">These are your own guesses, not measured demand.</p>
            </div>
            {formError && <p className="text-sm text-rose-600">{formError}</p>}
            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:opacity-60">{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
