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
    <form onSubmit={submit} className="max-w-sm mx-auto my-16 bg-white rounded-[30px] p-7 space-y-4">
      <div className="text-center">
        <span className="grid place-items-center w-14 h-14 rounded-[20px] mx-auto mb-4 bg-gradient-to-br from-iris-500 to-iris-600 text-white"><Lock className="w-6 h-6" /></span>
        <h1 className="text-2xl font-bold text-ink-900">Open Procurement</h1>
        <p className="text-sm text-ink-500 mt-1">Enter the team's access code. This browser will remember it.</p>
      </div>
      <Field label="Access code">
        <input type="password" autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} className={inputClass} />
      </Field>
      <ErrorNote>{state.error}</ErrorNote>
      <Button type="submit" variant="primary" busy={state.busy} disabled={!code.trim()} className="w-full">Open</Button>
    </form>
  );
}
