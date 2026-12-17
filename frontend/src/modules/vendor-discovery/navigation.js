// Asks the app to show another page. App.jsx already listens for this event (it is the
// same one Procurement's "Scan the bill" uses in lib/billScan.js), so nothing else is needed.
export const NAVIGATE_EVENT = 'aura:open-page';

export const navigateTo = route => window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: route }));

/** Calls handler(route) whenever somebody calls navigateTo(). Returns the cleanup function. (Used by tests.) */
export function onNavigate(handler) {
  const listener = e => handler(e.detail);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => window.removeEventListener(NAVIGATE_EVENT, listener);
}
