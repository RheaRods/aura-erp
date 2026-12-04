<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Purchase order {{ $po->po_number }}</title>
@include('procurement::supplier-style')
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
