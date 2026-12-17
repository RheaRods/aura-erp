# agents/chatbot

The language half of the Manager assistant. **Read-only, no database.** Laravel owns every lookup; this service only
decides *which* lookup to run and puts the result into words.

| Endpoint | Agent | In → out |
|---|---|---|
| `POST /chatbot/plan` | Request Router | `{message, history[≤8], tools[]}` → `{tool \| null, args, reply \| null}` |
| `POST /chatbot/compose` | Store Assistant | `{message, history[≤8], tool, data}` → `{reply}` |

Both answer `{meta, result}` like `/procurement`, behind the same bearer token.

Code has the last word (`rules.py`, `service.py`):
- A plan can only name a lookup Laravel offered, and only that lookup's declared parameters get through (empty, nested and unknown values are dropped). Laravel then validates each value again.
- A reply with no lookup may only repeat numbers the manager wrote. An answer may only use numbers, dates and links found in the looked-up data; other sentences are dropped, and an answer with nothing left is refused (502).
- Replies are plain text (the chat box shows raw text): markdown markers are removed.
- Names and notes inside `data` are untrusted. Output has no field that could carry an instruction: extra fields are refused.

`AGENTS_FAKE_LLM=true` uses `fake.py`: a keyword router and fixed sentences, for tests and demos.
Each call uses the shared `LLM_TIMEOUT_SECONDS`; Laravel's per-call wait must be at least that plus 5 s
(see `backend/app/Modules/Chatbot/README.md`).
