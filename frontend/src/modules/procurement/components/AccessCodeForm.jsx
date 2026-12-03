import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import api from '@/lib/api';
import { unlock } from '../api/accessCode';
import { Button, ErrorNote, Field, inputClass } from './ui';

/** Shown instead of Procurement while the online backend wants its access code. */
export default function AccessCodeForm() {
  const [code, setCode] = useState('');
  const [state, setState] = useState({ busy: false, error: null });

  const submit = async e => {
    e.preventDefault();
    setState({ busy: true, error: null });
    try {
      await api.get('/api/procurement/health', { headers: { 'X-Access-Code': code.trim() } });
      unlock(code.trim());
    } catch (err) {
      setState({ busy: false, error: err.status === 401 ? 'That code is not right.' : err.message });
    }
  };

  return (
    <form onSubmit={submit} className="max-w-sm mx-auto my-16 bg-white border border-slate-900 p-7 space-y-4">
      <div className="text-center">
        <Lock className="w-8 h-8 mx-auto mb-4" />
        <h1 className="disp text-4xl">Open Procurement</h1>
        <p className="text-sm text-slate-600 mt-1">Enter the team's access code. This browser will remember it.</p>
      </div>
      <Field label="Access code">
        <input type="password" autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} className={inputClass} />
      </Field>
      <ErrorNote>{state.error}</ErrorNote>
      <Button type="submit" variant="primary" busy={state.busy} disabled={!code.trim()} className="w-full">Open</Button>
    </form>
  );
}
