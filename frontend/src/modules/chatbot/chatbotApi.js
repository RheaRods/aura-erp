// Calls to the Laravel chatbot (backend/app/Modules/Chatbot). Read-only: it only asks questions.
// Built on lib/api.js like every other module. lib/api.js sends the signed-in person's token with every call,
// and the server checks that person's role: no access code is needed here. It does not use cachedApi: that one
// forgets every cached Procurement answer after a POST.
import api from '@/lib/api';

/** Ask one question. Resolves to { reply, tools_used, request_id, actions }. Rejects with an ApiError. */
/** history: the earlier turns of this chat as [{ role: 'user' | 'assistant', content }], so follow-up questions make sense. */
export async function askAssistant(message, { signal, history = [] } = {}) {
  return api.post('/api/chatbot/message', history.length ? { message, history } : { message }, { signal });
}

export default { askAssistant };
