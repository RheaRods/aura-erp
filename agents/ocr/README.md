# agents/ocr

Reserved for the OCR's AI part: reading the text of a supplier bill with Groq and returning the rows.

**Not built yet on purpose.** Today the same reader runs as a Supabase Edge Function (`parse-invoice`, already deployed with the
Groq key). Only Laravel calls it (`backend/app/Modules/Ocr/Services/ParseClient.php`, settings `OCR_PARSE_URL` / `OCR_PARSE_KEY`),
and a reference copy of its code is in `docs/ocr/parse-invoice/`.

When it moves here it will follow `agents/procurement` (router, service, schemas, the shared `core/llm.py`), with no database access:
Laravel sends the bill text, checks the JSON that comes back, and saves it. Until then nothing in `agents/main.py` changes.
