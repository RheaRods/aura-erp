// @ts-nocheck
// This file runs on Supabase (Deno). VS Code only knows Node, so it shows red marks on "Deno" and on the .ts import.
// The line above switches those marks off. It does not change how the function runs.
import { repairInvoice, type RawItem } from "./repair.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-120b"; // text model: used only when no picture is sent (backup path)
// Vision model: looks at the bill photo itself. Groq retires models from time to time, so the name can be changed
// with the secret GROQ_VISION_MODEL (Supabase -> Edge Functions -> Secrets) without touching the code.
const VISION_MODEL_DEFAULT = "qwen/qwen3.8-27b";
const CONFIDENCE_THRESHOLD = 0.75;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const groqApiKey = Deno.env.get("GROQ_API_KEY") ?? "";
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
    if (!groqApiKey && !geminiApiKey) {
      return jsonResponse({ error: "OCR provider key not configured (set GEMINI_API_KEY and/or GROQ_API_KEY)." }, 503);
    }

    const body = await req.json();
    const ocrText: string = typeof body?.ocr_text === "string" ? body.ocr_text : "";
    const imageBase64: string = typeof body?.image_base64 === "string" ? body.image_base64 : "";
    const imageMime: string = typeof body?.image_mime === "string" ? body.image_mime : "image/jpeg";
    if (!imageBase64 && ocrText.trim().length === 0) {
      return jsonResponse({ error: "No bill image or text was provided." }, 400);
    }

    let extraction;
    try {
      extraction = await runExtraction(
        { groq: groqApiKey, gemini: geminiApiKey },
        imageBase64 ? { imageBase64, imageMime } : { ocrText },
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error("Groq extraction failed", detail);
      return jsonResponse({
        error: `Could not extract line items from the bill. ${detail}`,
        debug_raw_ocr_text: ocrText,
        debug_stage: imageBase64 ? "vision" : "extraction",
      }, 502);
    }

    return jsonResponse({
      line_items: extraction.line_items,
      supplier: extraction.supplier,
      bill_number: extraction.bill_number,
      header: extraction.header,
      validation: extraction.validation,
      total_items: extraction.line_items.length,
      items_needing_review: extraction.line_items.filter((i: any) => i.needs_review).length,
      debug_raw_ocr_text: ocrText,
      reader: extraction.reader,          // which AI read this bill, e.g. "gemini (gemini-3.8-flash)"
      reader_notes: extraction.reader_notes, // readers that were tried first and failed, with the reason
      elapsed_ms: extraction.elapsed_ms,     // how long the reading took
      debug_reader: imageBase64 ? "vision" : "text",
      debug_groq_raw: extraction.debug_raw,
    });
  } catch (err) {
    console.error("parse-invoice error", err);
    return jsonResponse({ error: "Something went wrong while extracting invoice data.", debug_stage: "request" }, 500);
  }
});

type ReaderInput = { ocrText?: string; imageBase64?: string; imageMime?: string };

function buildSystemPrompt(useImage: boolean): string {
  return `You are an invoice / cash-memo data extraction assistant. You get ${useImage ? "a photo of a bill" : "raw, messy OCR text of a scanned or photographed bill"} (it may be a tax invoice, a printed dot-matrix cash memo, a restaurant bill or a thermal receipt).

Return EVERY product or service row and also the bill's header and footer details.

LINE ITEMS
- A row normally has: item name, optional HSN/SAC code, quantity, rate, amount.
- ALWAYS: quantity x rate = amount. Use this to decide which numbers belong where.
- The size or weight written inside the item name ("200 GM", "1 KG", "1 LT", "500 ML", "75 GM") is PART OF THE NAME. It is NEVER the quantity. Keep it in item_name.
- The quantity is the number in the "Qty / Quantity" column. In shop bills it is very often 1.000, 2.000 and so on.
- If the table has two quantity columns (for example Kgs and Bags), use the one for which quantity x rate = amount.
- Copy the digits EXACTLY as they are printed on the bill. Do NOT round or "improve" numbers yourself, and never invent a row or a number. The application re-checks every row with arithmetic afterwards.
- If the bill has no quantity column (many receipts list only the item and its price), use quantity 1 and put the price in both rate and amount. If a quantity is written inside the row (for example "2 @ 3.50"), use it.
- IGNORE anything that is not part of the printed bill: handwriting, pen notes, stamps, signatures, seals, logos, creases. Never turn handwriting into a row.
- Tax-code letters or numbers printed after a price (such as "F3", "N2", "T") are not part of the amount.
- On a restaurant bill the dishes are the rows; service charge, GST, CGST, SGST and round-off are not rows.
- If the table has an MRP column and a Savings / Discount column, the rate is NOT the MRP: rate = the row's final amount divided by its quantity.
- unit: the unit of measure if printed (Nos, Kg, Ltr, Pcs, Box ...), else null. gst_rate: the GST percentage of the row (for example 5 or 18) if the row or its HSN summary shows it, else null.
- If a word is hard to read, give your best reading and lower that row's confidence; do not leave the row out.
- A long item name often wraps onto the next line (that second line has no quantity or price). Join both lines into ONE item_name, for example "Black Dal House Made White Butter". Never cut a name short and never drop its first letters.
- Keep the rows in the same order as on the bill. Do not merge rows and do not skip rows.
- Do NOT put these in line_items: column headers, subtotal / total lines, discount lines, tax lines, round-off, payment lines.

HEADER / FOOTER FIELDS (null if not visible, never guess)
- supplier: the SELLER, the shop / company that issued the bill ("Sold By", "From", "M/s ...", the name at the very top). Never the buyer.
- supplier_gstin: the seller's GSTIN / GST No (15 characters). supplier_pan: the seller's PAN (10 characters), if printed.
- supplier_phone, supplier_email, supplier_address: the seller's contact details and address, if printed.
- bill_to_name, bill_to_address, bill_to_gstin: the BUYER ("Bill To", "Billed To", "Buyer", "Customer"). ship_to_name, ship_to_address: "Ship To" / "Deliver To" / "Consignee". place_of_supply: if printed.
- bill_number: "Bill No", "Invoice No", "Cash Memo No", "Inv #" etc. Include prefix/suffix letters.
- invoice_date: the bill date, written as YYYY-MM-DD. Indian bills are DD/MM/YYYY or DD/MM/YY (day first, month second): 24/11/2003 -> "2003-11-24", 27/04/24 -> "2024-04-27". A bill never has a month above 12.
- due_date: payment due date if present, as YYYY-MM-DD.
- po_number: purchase order / PO / order number printed on the bill.
- payment_terms: for example "Net 30 days", "Immediate", "50% advance". payment_mode: cash / card / UPI / bank transfer / credit if printed.
- subtotal: the total BEFORE discount and tax (often called "Total", "Sub Total", "Gross", "Taxable Value").
- discount_total: total discount amount (a positive number). 0 if the bill shows 0.00.
- cgst_total, sgst_total, igst_total: the total CGST, SGST / UTGST and IGST amounts in rupees (not the percentages), if printed.
- tax_total: total GST / tax amount = CGST + SGST + IGST, if printed or if those parts are printed, else null.
- round_off: the round-off amount if printed (can be negative).
- grand_total: the final payable amount ("Net Total", "Grand Total", "Invoice Total", "Total Payable", "Amount Due").
- bank_name, bank_account_name, bank_account_no, bank_ifsc: the supplier's bank details printed on the bill, if any.
- item_count: the number of items or the quantity count if the bill prints it (for example "Items: 15"), else null.

Respond with ONLY one JSON object, no markdown, no explanation:
{
  "supplier": "string or null",
  "supplier_gstin": "string or null",
  "supplier_pan": "string or null",
  "supplier_phone": "string or null",
  "supplier_email": "string or null",
  "supplier_address": "string or null",
  "bill_to_name": "string or null",
  "bill_to_address": "string or null",
  "bill_to_gstin": "string or null",
  "ship_to_name": "string or null",
  "ship_to_address": "string or null",
  "place_of_supply": "string or null",
  "bill_number": "string or null",
  "invoice_date": "YYYY-MM-DD or null",
  "due_date": "YYYY-MM-DD or null",
  "po_number": "string or null",
  "payment_terms": "string or null",
  "payment_mode": "string or null",
  "subtotal": number or null,
  "discount_total": number or null,
  "cgst_total": number or null,
  "sgst_total": number or null,
  "igst_total": number or null,
  "tax_total": number or null,
  "round_off": number or null,
  "grand_total": number or null,
  "bank_name": "string or null",
  "bank_account_name": "string or null",
  "bank_account_no": "string or null",
  "bank_ifsc": "string or null",
  "item_count": number or null,
  "line_items": [
    { "item_name": "name including its size, e.g. SAKHAR 1 KG", "hsn_code": "string or null", "quantity": number or null, "unit": "string or null", "rate": number or null, "gst_rate": number or null, "amount": number or null, "confidence": 0.0 to 1.0 }
  ]
}

If there are no line items return "line_items": []. confidence = how sure you are that this row was read correctly (0 to 1).`;
}

/** One call to Groq. With a picture it uses the vision model, without one the text model. Returns the raw text answer. */
async function callGroq(apiKey: string, systemPrompt: string, input: ReaderInput): Promise<string> {
  const useImage = !!input.imageBase64;
  const model = Deno.env.get("GROQ_VISION_MODEL") || VISION_MODEL_DEFAULT;
  const body: Record<string, unknown> = useImage
    ? {
        model,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: "Read this bill carefully, top to bottom, and return the JSON described above. Read every digit exactly as printed." },
              { type: "image_url", image_url: { url: `data:${input.imageMime || "image/jpeg"};base64,${input.imageBase64}` } },
            ],
          },
        ],
        // The reader only has to copy what it sees, so no long "thinking" (it is slow and can break the JSON).
        reasoning_effort: "none",
        temperature: 0.1,
        max_completion_tokens: 8000,
        response_format: { type: "json_object" },
      }
    : {
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Extract all line items from this invoice OCR text:\n\n${input.ocrText}` },
        ],
        temperature: 0.1,
        max_tokens: 8000,
      };

  const resp = await fetch(GROQ_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Groq extraction ${resp.status}: ${text}`);
  }
  const data = await resp.json();
  const rawContent = data?.choices?.[0]?.message?.content ?? "{}";
  if (typeof rawContent !== "string") {
    throw new Error("Groq returned no text content");
  }
  return rawContent;
}

/**
 * One call to Gemini (Google) with the bill photo. Returns the raw text answer.
 * Gemini 3 models "think" for a long time by default (this made scans take 30+ seconds), and reading a bill does not
 * need that, so thinking is set to LOW. Google also advises leaving the temperature at its default for Gemini 3.
 */
async function callGemini(apiKey: string, model: string, systemPrompt: string, input: ReaderInput, timeoutMs: number): Promise<string> {
  const send = (generationConfig: Record<string, unknown>) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{
          role: "user",
          parts: [
            { text: "Read this bill carefully, top to bottom, and return the JSON described above. Read every digit and every letter exactly as printed." },
            { inline_data: { mime_type: input.imageMime || "image/jpeg", data: input.imageBase64 } },
          ],
        }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

  let resp = await send({ responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } });
  if (resp.status === 400) {
    // an older model that does not know "thinkingLevel": ask again the plain way
    resp = await send({ responseMimeType: "application/json" });
  }
  if (!resp.ok) {
    const body = await resp.text();
    let why = body.slice(0, 200);
    try { why = JSON.parse(body)?.error?.message ?? why; } catch { /* keep the raw text */ }
    throw new Error(`Gemini ${model} ${resp.status}: ${String(why).slice(0, 160)}`);
  }
  const data = await resp.json();
  const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
  if (!text.trim()) throw new Error(`Gemini ${model} returned no text (${data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? "empty"})`);
  return text;
}

/**
 * Reads one bill. With a photo the readers are tried in this order and the first that answers wins:
 *   1. Gemini (needs the secret GEMINI_API_KEY)  - the most accurate on photographed bills
 *   2. Groq vision model                          - second choice
 * Without a photo (the browser's backup path) the text model on Groq reads the OCR text.
 * Every reader that failed is listed in reader_notes, so the screen can say WHY a better reader was not used.
 */
async function runExtraction(keys: { groq: string; gemini: string }, input: ReaderInput) {
  const useImage = !!input.imageBase64;
  const systemPrompt = buildSystemPrompt(useImage);
  const notes: string[] = [];
  let raw: string | null = null;
  let reader = "";
  const started = Date.now();
  const secs = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  const GEMINI_BUDGET_MS = 40_000; // Gemini gets at most 40 seconds in total, then Groq takes over (a demo must not hang)

  if (useImage) {
    if (keys.gemini) {
      // Google's servers are sometimes "overloaded" (503) for a few seconds. So: go through the models, and if they
      // were only busy, wait a moment and go round again, all inside the 40 second budget.
      let models = (Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite,gemini-2.5-flash")
        .split(",").map((m: string) => m.trim()).filter(Boolean);
      const lastError = new Map<string, string>();
      for (let round = 0; raw === null && round < 3 && models.length > 0; round++) {
        let busy = false;
        for (const model of [...models]) {
          const left = GEMINI_BUDGET_MS - (Date.now() - started);
          if (left < 4000) break;
          try {
            raw = await callGemini(keys.gemini, model, systemPrompt, input, Math.min(25_000, left));
            reader = `Gemini (${model})`;
            break;
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            lastError.set(model, `${msg} [after ${secs()}]`);
            if (/ (404|400|403|401) /.test(msg)) models = models.filter((m: string) => m !== model); // will never work: stop asking it
            else busy = true; // 503 / 429 / timeout: try again
          }
        }
        if (raw !== null || !busy || GEMINI_BUDGET_MS - (Date.now() - started) < 6000) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (raw === null) notes.push(...lastError.values());
    } else {
      notes.push("GEMINI_API_KEY is not set, so Gemini was skipped.");
    }
    if (raw === null && keys.groq) {
      const model = Deno.env.get("GROQ_VISION_MODEL") || VISION_MODEL_DEFAULT;
      try {
        raw = await callGroq(keys.groq, systemPrompt, input);
        reader = `Groq (${model})`;
      } catch (e) {
        notes.push((e instanceof Error ? e.message : String(e)).slice(0, 400));
      }
    }
    if (raw === null) throw new Error(notes.join(" | ") || "No picture reader is configured.");
  } else {
    if (!keys.groq) throw new Error("GROQ_API_KEY is not set (it is needed for the text reader).");
    raw = await callGroq(keys.groq, systemPrompt, input);
    reader = `Groq text (${GROQ_MODEL})`;
  }
  return { ...finishExtraction(raw), reader, reader_notes: notes, elapsed_ms: Date.now() - started };
}

/** Turns the reader's raw answer into checked rows (the arithmetic repair runs here). */
function finishExtraction(rawContent: string) {
  let parsed: any;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    const cleaned = rawContent
      .replace(/\s*```(?:json)?\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("Could not parse JSON from Groq response");
      parsed = JSON.parse(jsonMatch[0]);
    }
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Groq returned an invalid extraction object");
  }

  const items: any[] = Array.isArray(parsed.line_items) ? parsed.line_items : [];
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

  const rawItems: RawItem[] = items.map((entry: any) => ({
    item_name: String(entry.item_name ?? ""),
    hsn_code: str(entry.hsn_code),
    quantity: num(entry.quantity),
    rate: num(entry.rate),
    amount: num(entry.amount),
    confidence: clampConfidence(entry.confidence ?? 0.5),
  }));

  // GST: use the printed total, or add CGST + SGST + IGST when only the parts are printed
  const taxParts = [num(parsed.cgst_total), num(parsed.sgst_total), num(parsed.igst_total)].filter((v): v is number => v !== null);
  const taxTotal = num(parsed.tax_total) ?? (taxParts.length ? Math.round(taxParts.reduce((a, b) => a + b, 0) * 100) / 100 : null);

  // Repair misread digits with arithmetic (qty x rate = amount) and the bill's own total.
  const fixed = repairInvoice(rawItems, {
    grand_total: num(parsed.grand_total),
    subtotal: num(parsed.subtotal),
    discount_total: num(parsed.discount_total),
    tax_total: taxTotal,
    item_count: num(parsed.item_count),
  });

  const line_items = fixed.items.map((it, i) => ({
    ...it,
    unit: str(items[i]?.unit),
    gst_rate: num(items[i]?.gst_rate),
    needs_review: it.needs_review || it.confidence < CONFIDENCE_THRESHOLD,
  }));

  return {
    supplier: str(parsed?.supplier),
    bill_number: str(parsed?.bill_number),
    header: {
      invoice_date: isoDate(parsed?.invoice_date),
      due_date: isoDate(parsed?.due_date),
      po_number: str(parsed?.po_number),
      supplier_gstin: cleanId(parsed?.supplier_gstin),
      supplier_pan: cleanId(parsed?.supplier_pan),
      supplier_phone: str(parsed?.supplier_phone),
      supplier_email: str(parsed?.supplier_email),
      supplier_address: str(parsed?.supplier_address),
      bill_to_name: str(parsed?.bill_to_name),
      bill_to_address: str(parsed?.bill_to_address),
      bill_to_gstin: cleanId(parsed?.bill_to_gstin),
      ship_to_name: str(parsed?.ship_to_name),
      ship_to_address: str(parsed?.ship_to_address),
      place_of_supply: str(parsed?.place_of_supply),
      payment_terms: str(parsed?.payment_terms),
      payment_mode: str(parsed?.payment_mode),
      subtotal: num(parsed?.subtotal),
      discount_total: num(parsed?.discount_total),
      cgst_total: num(parsed?.cgst_total),
      sgst_total: num(parsed?.sgst_total),
      igst_total: num(parsed?.igst_total),
      tax_total: taxTotal,
      round_off: num(parsed?.round_off),
      grand_total: fixed.grand_total,
      bank_name: str(parsed?.bank_name),
      bank_account_name: str(parsed?.bank_account_name),
      bank_account_no: str(parsed?.bank_account_no),
      bank_ifsc: cleanId(parsed?.bank_ifsc),
      item_count: num(parsed?.item_count),
    },
    validation: fixed.check,
    line_items,
    debug_raw: rawContent,
  };
}

/** GSTIN, PAN and IFSC have no spaces and no lower case letters. */
function cleanId(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.replace(/\s+/g, "").toUpperCase() : null;
}

/** Accepts YYYY-MM-DD or DD/MM/YYYY (also - and .) and returns YYYY-MM-DD, or null. */
function isoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  let y: number, m: number, d: number;
  let r = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else {
    r = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2}|\d{4})$/);
    if (!r) return null;
    d = +r[1]; m = +r[2]; y = +r[3];
    if (y < 100) y += y > 70 ? 1900 : 2000;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function clampConfidence(c: number): number {
  const n = Math.max(0, Math.min(1, Number(c) || 0));
  return Math.round(n * 1000) / 1000;
}