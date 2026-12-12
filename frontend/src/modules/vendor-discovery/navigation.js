// The app has no router: App.jsx shows a page by a `currentRoute` name. This lets any
// component ask for another page without passing setCurrentRoute through every file.
// App.jsx listens (see START_HERE.md, step 5).
export const NAVIGATE_EVENT = 'aura:open-page';

export const navigateTo = route => window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: route }));

/** Call handler(route) whenever somebody calls navigateTo(). Returns the cleanup function. */
export function onNavigate(handler) {
  const listener = e => handler(e.detail);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => window.removeEventListener(NAVIGATE_EVENT, listener);
}
