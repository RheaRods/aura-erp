<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Purchase order {{ $po->po_number }}</title>
<style>
body{margin:0;padding:24px 16px;background:#f1f5f9;color:#0f172a;font:16px/1.5 system-ui,Arial,sans-serif}
main{max-width:520px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px}
h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px}.muted{color:#475569;font-size:14px}
table{width:100%;border-collapse:collapse;margin:0 0 16px;font-size:15px}td{padding:8px 0;border-top:1px solid #e2e8f0}td:last-child{text-align:right}
label{display:block;font-size:14px;margin-bottom:4px}textarea{width:100%;box-sizing:border-box;padding:8px;border:1px solid #94a3b8;border-radius:6px;font:inherit;margin-bottom:16px}
button{width:100%;padding:14px;border:0;border-radius:8px;color:#fff;font:inherit;font-weight:700;cursor:pointer}.confirm{background:#047857}.decline{background:#be123c}
.done{padding:12px;border-radius:8px;background:#ecfdf5}.info{padding:12px;border-radius:8px;background:#fef3c7}
</style>
</head>
<body>
<main>
<h1>Purchase order {{ $po->po_number }}</h1>
<p class="muted">{{ config('procurement.email.store_name') }} → {{ $po->supplier?->name }}</p>

@if ($state === 'open')
<table>
@foreach ($po->lines as $line)
<tr><td>{{ $line->item_description }}<br><span class="muted">{{ (float) $line->quantity }} × ₹{{ number_format((float) $line->unit_price, 2) }}</span></td><td>₹{{ number_format((float) $line->quantity * (float) $line->unit_price, 2) }}</td></tr>
@endforeach
<tr><td><b>Total</b></td><td><b>₹{{ number_format((float) $po->total_amount, 2) }}</b></td></tr>
<tr><td>Delivery date</td><td>{{ $po->expected_delivery?->format('j F Y') }}</td></tr>
</table>
<form method="post" action="{{ $action }}">
@if ($intent === 'confirm')
<p>Press the button to confirm that you will supply this order as shown.</p>
<button class="confirm">Yes, confirm this order</button>
@else
<label for="note">Reason (optional)</label>
<textarea id="note" name="note" rows="3" maxlength="500"></textarea>
<button class="decline">We can't supply this order</button>
@endif
</form>
<p class="muted" style="margin:16px 0 0">Different price, quantity or date? Please reply to our email instead.</p>
@elseif ($state === 'confirmed')
<p class="done">Thank you. This order is confirmed.</p>
@elseif ($state === 'declined')
<p class="done">Thank you for letting us know. You have declined this order, so there is nothing more to do.</p>
@elseif ($state === 'review')
<p class="info">We have your offer and are looking at it. We will get back to you.</p>
@else
<p class="info">This order is no longer open, so it can't be answered here. Please reply to our email if you have a question.</p>
@endif
</main>
</body>
</html>
