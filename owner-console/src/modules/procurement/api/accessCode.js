// The shared access code of an online backend (RequireAccessCode), kept in this
// browser. Goes away once the app has a real login.
import { useSyncExternalStore } from 'react';

const KEY = 'aura.procurement.accessCode';
let code = localStorage.getItem(KEY) || '';
let locked = false; // the backend asked for a code, or refused ours
const listeners = new Set();
const set = next => {
  locked = next;
  listeners.forEach(l => l());
};
const subscribe = l => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const accessHeaders = () => (code ? { 'X-Access-Code': code } : {});
export const lock = () => set(true);
export function unlock(next) {
  code = next;
  localStorage.setItem(KEY, next);
  set(false);
}
export const useLocked = () => useSyncExternalStore(subscribe, () => locked);
