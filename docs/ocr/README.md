# Invoices / OCR module

Owner: **Britnie**

What a supplier's bill goes through between arriving as a photo and being paid — and what happens when the
bill and the goods disagree.

To get it running, see `SETUP.md`.

---

## The one idea

> **A bill is only paid for goods that actually arrived and passed inspection.**

Everything here exists to serve that. Stock follows the goods, money follows the stock, and anything that
does not add up is held until a person answers it.

---

## The ordinary path

```
Scan the bill  →  Check what was read  →  Match it  →  Pay it
```

**Scan.** A photo or PDF goes to the reading service, which returns the supplier, the bill number, the date,
the lines and the total.

**Check.** The manager sees what was read and fixes anything wrong. Nothing is taken on trust.

**Match.** The three-way match, and the heart of the module. Each bill line is set against two other things:

| Compared | Question |
|---|---|
| Order ↔ goods received | Did we get what we ordered? |
| Goods received ↔ bill | Are we billed only for what we got? |
| Order ↔ bill | Are the item, rate and quantity as agreed? |

They are joined through `po_lines.id` — the order line is what ties a bill line to a goods receipt. The
rates are compared before tax.

A clean match can be paid. Anything else is **held**.

**Pay.** `processing → pending → awaiting_approval → approved → paid`. A bill that failed the match cannot
enter this at all; it has to go through a case first.

---

## When the bill and the goods disagree

Two things go wrong in a shop, and they are not the same problem:

- **Damaged** — the goods arrived but failed inspection. They exist, they are in the building, they cannot
  be sold.
- **Short** — the goods never arrived.

Both open a **delivery case**, which runs like this:

```
Found  →  Asked the supplier  →  They replied  →  Sorted out  →  Solved
```

| Stage | What happens |
|---|---|
| **Found** | The match catches it, or it is spotted in the goods receipts before any bill arrives |
| **Asked** | An email goes to the supplier. The manager reads and approves the wording first |
| **Replied** | The supplier answers in their own inbox. AURA reads it and suggests what they said |
| **Sorted out** | Replacement, collection, credit note or refund — tracked separately |
| **Solved** | The case closes and the bill it was holding is released |

### There is no supplier interface, by design

Suppliers never see AURA. No login, no portal, no link into the system. They get a plain email and reply
to it however they like, and the manager records what they said.

The buttons in the email are `mailto:` links — they open the supplier's own email program with the reply
already started. They look like a portal and are nothing of the kind.

### Reading the replies

`SupplierReplyMonitor` reads the shop's mailbox and files each reply against its case. A reply is matched
by the mail threading where it exists, and otherwise by the `Reference: DC-...` line our own email asks the
supplier to keep — a `mailto:` reply is a new message and carries no threading at all, so the reference is
what does the work.

`SupplierReplyParser` then reads the text and suggests the answer: which option, what date, how many.

**Nothing it finds changes anything.** A reply is a *suggestion*, shown beside the supplier's actual words,
in fields the manager can edit, with a confidence and the reasons behind it. A parser that quietly books a
wrong date is worse than no parser.

Checked by the button on the Deliveries screen, or unattended with:

```bash
php artisan ocr:check-replies
```

---

## Damaged goods never become stock

The rule the module exists to enforce.

```
100 received  ─┬─  95 accepted   →  stock_ledger   →  can be sold
               └─   5 damaged    →  blocked_stock  →  cannot be sold, ever
```

Rejected goods are held in `blocked_stock` and **nowhere else**. They are not stock, not available, not
valued as stock. They leave that table only when somebody records what actually happened to them: the
supplier collected them, they went back, or they were written off.

Nothing in this module ever moves a unit from blocked stock into sellable stock. A replacement arriving is
a *new* goods receipt, counted on its own merits.

---

## Stock follows the goods, not the bill

The module used to add stock when a bill was **paid**, using the **billed** quantity. So 100 billed against
90 accepted added 100 units — ten of which never existed.

Now stock moves when goods are **received and accepted**:

- `StockPostingService` (in `app/Services/`, owned by no module) posts the accepted quantity
- `PostStockOnGoodsReceipt` listens for the `created` event that Procurement's `GoodsReceipt` model already
  fires, so **no file in Procurement is touched**
- `stock_postings.goods_receipt_id` is `UNIQUE`, so a receipt can never post twice
- A corrected receipt posts only the difference; the original movement is never rewritten

Off until `STOCK_POST_ON_RECEIPT=true`. The old path is still there and still works; it has not been removed
because removing it before the new one is verified would leave AURA with nothing adding stock at all.

Details for the Procurement owner: `STOCK_POSTING_FOR_RHEA.md`.

---

## Where things live

```
backend/app/Modules/Ocr/
  Controllers/      5 controllers, 42 routes under /api/ocr
  Services/         InvoiceService        the payment state machine
                    ThreeWayMatcher       order vs goods vs bill
                    ExceptionFinder       what disagrees, and by how much
                    DeliveryCaseService   the case lifecycle
                    CaseMailer            supplier emails, no links
                    SupplierReplyMonitor  reads the mailbox
                    SupplierReplyParser   reads one reply
                    BlockedStockService   goods that failed inspection
                    ToleranceService      how short is too short
  Listeners/        PostStockOnGoodsReceipt
  Console/          ocr:check-replies
  config.php        every setting, all off by default
  routes.php

backend/app/Services/StockPostingService.php      shared, in no module
backend/config/stock.php

frontend/src/modules/ocr/
  pages/            Scan → Review → Match, then Payments, Deliveries, Owner, History
  components/       the match panels, the exception panel, the tie-out
  hooks/            useDeliveryCases, useInvoiceHistory
  utils/            match maths, labels

docs/migrations/    plain SQL, applied by hand. Every apply has a rollback
```

---

## Tables

**Added by this module:** `invoices`, `invoice_line_items`, `delivery_cases`,
`delivery_case_commitments`, `delivery_case_events`, `delivery_case_emails`, `delivery_case_replies`,
`blocked_stock`, `tolerance_settings`, `stock_postings`

**Read, never written:** `purchase_orders`, `po_lines`, `goods_receipts`, `suppliers`, `item_master`

**Written only with stock posting on:** `stock_ledger`, as `RESTOCK` rows continuing the running
`current_stock`

`inventory` is not used. It is empty and nothing writes to it.

---

## Known gaps

Honest list, so nobody finds these the hard way.

- **Replacement arrival is manual.** When replacement goods turn up, the manager has to press *It arrived*
  on the case. AURA does not yet notice the new goods receipt and offer to confirm it.
- **The owner approves a released bill with no context.** They see the amount but not that it was held, why,
  or how it was settled. A panel on the bill was designed but not built.
- **Who approves payment is unsettled.** The current design has the owner approve every bill. For a shop
  with one manager and many bills that is friction; the alternative is the manager handling everything up to
  a limit. Not decided.
- **A damaged quantity corrected to zero leaves its hold behind.** `blocked_stock` cannot hold a quantity of
  zero, so the row is flagged in the log for a person rather than cleared. The `cancelled` status needed to
  do it properly has been added to the table but is not used yet.
- **`stock_ledger` has two `SYNTHETIC_DEMO` rows.** They are part of the running balance, so deleting them
  would corrupt every row after. They need a physical count and one adjustment movement.
- **Stock posting needs the Inventory owner's agreement** before being switched on for real. Nothing wrote
  to `stock_ledger` before this.

---

## Things worth knowing before changing anything

**`StatusBadge` tones are `slate, blue, amber, green, red, violet`.** Any other value crashes the component
at render. There is no fallback.

**Shared parts come from Procurement** — `@/modules/procurement/components/ui` and `.../board`. They are
Rhea's. Use them; do not edit them.

**`php artisan serve` handles one request at a time.** Anything slow — reading a mailbox, sending an email —
blocks every other click while it runs. That is why the mailbox is not checked on a timer, and why sending
an email returns before the mail server is contacted.

**Nothing is marked sent unless the mail server accepted it.** A failure records `failed` with the reason.
This is deliberate and should stay that way.