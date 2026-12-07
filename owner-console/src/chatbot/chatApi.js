// Talks to the AURA FastAPI service. The Gemini key lives ONLY on that server, never in the browser.
const BASE = import.meta.env.VITE_AURA_API_URL || 'http://localhost:8000';

const headers = (token) => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) });

export async function sendChat(kind, message, history, token) {
  let res;
  try {
    res = await fetch(`${BASE}/chat/${kind}`, {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ message, history: history.slice(-8).map(({ role, content }) => ({ role, content })) }),
    });
  } catch {
    const err = new Error("I can't reach the assistant service right now. Check that it is running and try again.");
    err.status = 0;
    throw err;
  }
  if (!res.ok) {
    let detail = 'Something went wrong. Please try again.';
    try { detail = (await res.json()).detail || detail; } catch { /* keep default */ }
    const err = new Error(typeof detail === 'string' ? detail : 'Please check your message and try again.');
    err.status = res.status;          // 401 = not logged in / session expired, 403 = role not allowed
    throw err;
  }
  return res.json(); // { reply, tools_used, demo_data, request_id, actions: [{ id, label, params }] }
}

// Tells the server a suggested action was clicked (audit trail only). Never blocks or fails the UI.
export function logActionClick(kind, requestId, actionId, token) {
  fetch(`${BASE}/chat/action-click`, {
    method: 'POST', headers: headers(token), keepalive: true,
    body: JSON.stringify({ kind, request_id: requestId, action_id: actionId }),
  }).catch(() => {});
}
