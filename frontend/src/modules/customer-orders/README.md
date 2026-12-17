# Customer orders (B2C): the Orders tab

Owner: Akancha. The staff side of orders placed in the customer phone app.
A manager approves or rejects each order here. Nothing is confirmed, and no
stock is taken, until a manager approves.

## Files

| File | What it does |
|---|---|
| `components/OrdersTab.jsx` | The tab's body: number cards, the dark board, the drawers |
| `components/OrderPanel.jsx` | The chosen order in the purple panel, with each line's stock |
| `components/OrderDrawer.jsx` | The whole order from the right (the only view on phones) |
| `components/DecisionDrawer.jsx` | Asks before Approve or Reject; a reject needs a reason |
| `api/customerOrdersApi.js` | The four staff routes, through `@/lib/api` |
| `api/sampleOrders.js` | SAMPLE DATA, used only when `VITE_B2C_SAMPLE_ORDERS=true` |
| `hooks/useLoad.js` | Loading, error, "not set up" and a quiet refresh every 30 s |
| `utils/orderText.js` | Every status label, step and "Next:" line in one place |

## Who can do what

- `admin` and `manager`: see everything, approve, reject.
- `staff`: see everything, no buttons ("Only a manager can approve").
- The backend checks the same roles; the buttons only hide what it would refuse.

## See it before the backend exists

Put `VITE_B2C_SAMPLE_ORDERS=true` in your own `frontend/.env` (never in a
deployed build). The tab then runs on sample orders and says so on screen.
Remove the switch and `sampleOrders.js` once PR 2 is merged.

## Adding it to Sales & POS

`Sales.jsx` is Tanvi's page. Add the tab only after her `forecast-and-trend`
branch is merged, and change nothing else in that file:

```jsx
import OrdersTab from '@/modules/customer-orders/components/OrdersTab';
// a "Sales" / "Orders" switch at the top, then:
{tab === 'orders' ? <OrdersTab /> : /* Tanvi's sales content */}
```

The page keeps its own `PageHead` and `<div className="procurement">`; this
tab brings everything under the tab bar.

## What the backend must send (PR 2)

`GET /api/orders?status=&search=&per_page=`

```json
{
  "data": [{ "order_id": 1042, "status": "ordered", "fulfilment_type": "delivery", "payment_method": "cod",
             "payment_status": "pending", "total_amount": "1200.00", "item_count": 3,
             "contact_name": "Priya Naik", "contact_phone": "9876543210",
             "created_at": "2026-12-17T18:29:00+05:30", "waited_minutes": 84, "is_overdue": true }],
  "counts": { "ordered": 3, "confirmed": 1, "ready_for_pickup": 0, "out_for_delivery": 1,
              "delivered": 1, "not_delivered": 0, "rejected": 1, "cancelled": 1 },
  "summary": { "approved_today": 2, "rejected_today": 1, "value_on_hold": "3238.00", "overdue": 1 }
}
```

`counts` and `summary` cover every order, whatever the filter. `waited_minutes`
is set only while `ordered`; `is_overdue` is `waited_minutes > overdue_after_minutes` (60).

`GET /api/orders/{id}` returns `{ "order": { ...the list fields, "delivery_address", "note",
"reject_reason", "decided_by_name", "decided_at", "customer": { "name", "phone" },
"items": [{ "product_id", "product_name", "unit_of_measure", "unit_price", "quantity",
"line_total", "available_now" }], "history": [{ "event_type", "label", "by", "at", "note" }] } }`.
`available_now` = free on the shelf after every active hold; `history` is newest first.

`POST /api/orders/{id}/approve` and `POST /api/orders/{id}/reject` (`{ "reason" }`)
return `{ "order" }`. 409 when the order isn't `ordered` any more (the tab reloads),
422 when the reason is empty, 503 `orders_not_set_up` before B2C1 is run
(the tab then says customer ordering isn't switched on yet).

These are additions to the contract in `docs/b2c/API.md`: `item_count`,
`summary`, `customer`, `decided_by_name` and `history[].by` as a name.
