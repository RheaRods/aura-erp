# Stock posting at goods receipt — for Rhea

Hi Rhea. This is ready for you to wire in whenever you want. **I have not touched a single file of yours**,
and nothing changes until you turn it on.

## The problem

Right now **nothing in AURA adds stock when goods arrive.** `stock_ledger` has 10,556 `SALE` rows and only 2
`RESTOCK` rows, both marked `SYNTHETIC_DEMO`. A delivery is recorded in `goods_receipts` and stops there.

The Invoices module adds stock when a **bill is paid**, which is wrong in two ways: goods sit unsellable until
someone pays, and it posts the **billed** quantity rather than the **accepted** one, so damaged units would
become sellable stock. That switch is off by default and I am leaving it alone until your side works.

## The rule

> Stock moves when goods are **received and accepted**. Never when a bill is paid.
> Damaged units never become stock.

| | Usable stock |
| --- | --- |
| 100 received, all accepted | +100 |
| 100 received, 90 accepted, 10 damaged | **+90** |
| First delivery 55 accepted, second 40 accepted | **+95** |
| Bill scanned / approved / paid | **0** |
| Replacement arrives, 4 of 5 accepted | +4 |

## What I built

**One new file:** `backend/app/Services/StockPostingService.php`
**One new config file:** `backend/config/stock.php`
**One new table:** `stock_postings` (migration in `docs/migrations/stock_postings_apply.sql`)

Nothing else. No column added to `stock_ledger`, `goods_receipts`, `item_master` or `inventory`.

## What you need to add — one line

Wherever your code saves a goods receipt, after the receipt row exists and the transaction has committed:

```php
use App\Services\StockPostingService;

// ... after the goods receipt is saved and $receipt->id is known
app(StockPostingService::class)->postReceipt($receipt->id, auth()->user()?->name);
```

That is the whole integration. **Please tell me the file and method you put it in** so the docs match.

If you would rather not call it inline, it is also safe from a queued job or a scheduled command — it is
idempotent, so calling it twice is harmless.

### What it returns

```php
['posted' => 55.0, 'skipped' => null, 'ledger_id' => 812, 'stock' => 55.0, 'blocked' => 1]
```

- `posted` — units added this time (can be negative for a correction)
- `skipped` — a plain sentence when nothing was posted, e.g. *"Already posted. Nothing changed."*
- `blocked` — how many damaged rows were quarantined

**It never throws for a business reason.** No product in the item master, nothing accepted, already posted —
all come back in `skipped`. A stock problem can never stop your goods receipt from saving.

## What it guarantees

- **Posts exactly once per receipt.** `stock_postings.goods_receipt_id` is `UNIQUE`, so a double click, a
  retry or a replayed request cannot double the stock. The database enforces it, not hopeful code.
- **Only accepted units.** `min(quantity_accepted, quantity_received − damaged_qty)`, floored at 0.
- **Corrections never rewrite history.** If a receipt is edited from 55 accepted to 58, it posts a **+3**
  movement. The original +55 row is untouched.
- **Damaged units go to `blocked_stock`**, never to the ledger. If the Invoices module is not installed, that
  step is skipped quietly.
- **Refuses to double-count.** While `OCR_STOCK_ON_PAYMENT` is still on, it posts nothing and says so.

## Tested

Against a local PostgreSQL 16 with a copy of our schema:

| Test | Result |
| --- | --- |
| GRN 60 received / 55 accepted / 5 damaged → +55 | passed |
| Second GRN 40 accepted → total 95 | passed |
| **Posting both receipts again → still 95, still 2 ledger rows** | passed |
| Correction 55 → 58 accepted posts +3, original row untouched | passed |
| Migration applies and rolls back cleanly | passed |

## Turning it on, in this order

1. **Run** `docs/migrations/stock_postings_apply.sql`. Additive, changes nothing on its own.
2. **Check what would happen** before posting anything. This writes nothing:
   ```php
   app(App\Services\StockPostingService::class)->report();   // every receipt, accepted vs posted
   ```
3. **Add the one line** to your goods receipt code.
4. **Together, in one change:** set `STOCK_POST_ON_RECEIPT=true` and `OCR_STOCK_ON_PAYMENT=false` in `.env`,
   then `php artisan config:clear`. The order matters: with both on, nothing posts at all, by design.
5. **Test with one delivery** and check `stock_ledger`.
6. Once it works, I remove `addStock()` from the Invoices module. **Not before** — removing it first would
   leave AURA with nothing adding stock at all.

## Two things that need a decision, not code

**1. Tanvi — a new module writes to `stock_ledger`.** Nothing wrote to it before. The rows look like the
existing ones (`RESTOCK`, with `current_stock` carried forward), and `reference_id` is left `NULL` because
`goods_receipts.id` is a uuid and that column is an integer. The link lives in `stock_postings` instead. If
you would rather have an `ADJUSTMENT` type for corrections, it is one line in `config/stock.php` — but your
reports would need to know about it, so I left it as `RESTOCK`.

**2. The two `SYNTHETIC_DEMO` rows.** They are part of the running `current_stock`, so **deleting them would
corrupt every later row**. The right fix is a physical count and one adjustment movement per product, with
remarks saying what it is. Filter them out of reports if you like; never out of the balance.

## What is not covered

- **New products.** A PO line with no `product_id` cannot post stock, and you get
  *"Add the product first"* in `skipped`. Creating `item_master` rows belongs to Inventory, not here.
- **Expired goods.** `goods_receipts.condition` only allows `good`, `partially_damaged` and `damaged`. If you
  widen that CHECK to include `expired`, the blocked-stock side already handles it.

## Who should own this file

It is new and belongs to no module. I wrote it because the Invoices module was doing the wrong thing, but
posting stock is really Procurement's or Inventory's job. Take it over whenever you want — I have no claim on
it, and I will not change it without asking.