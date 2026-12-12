// Calls to the Laravel chatbot (backend/app/Modules/Chatbot). Read-only: it only asks questions.
// Built on lib/api.js like every other module. It sends the access code the same way the Procurement
// screens do, but it does not use cachedApi: that one forgets every cached Procurement answer after a POST.
import api from '@/lib/api';
import { accessHeaders, lock } from '@/modules/procurement/api/accessCode';

/** Ask one question. Resolves to { reply, tools_used, request_id, actions }. Rejects with an ApiError. */
/** history: the earlier turns of this chat as [{ role: 'user' | 'assistant', content }], so follow-up questions make sense. */
export async function askAssistant(message, { signal, history = [] } = {}) {
  try {
    return await api.post('/api/chatbot/message', history.length ? { message, history } : { message }, { headers: accessHeaders(), signal });
  } catch (err) {
    if (err.status === 401) lock(); // the backend asks for the access code
    throw err;
  }
}

export default { askAssistant };
