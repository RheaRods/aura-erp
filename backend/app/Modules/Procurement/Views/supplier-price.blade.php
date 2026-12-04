@php
    $qty = rtrim(rtrim(number_format((float) $request->quantity, 2, '.', ''), '0'), '.');
    $money = fn ($x) => '₹'.number_format((float) $x, 2);
    $day = fn ($d) => \Illuminate\Support\Carbon::parse($d)->format('j F Y');
    $sent = $state === 'answered' && ! $problems;
@endphp
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Your price for {{ $product }}</title>
@include('procurement::supplier-style')
</head>
<body>
<main>
<p class="muted">{{ config('procurement.email.store_name') }} → {{ $answer['supplier'] }}</p>
<h1>{{ $product }}</h1>
<table>
<tr><td>How much</td><td><b>{{ $qty }} {{ $unit }}</b></td></tr>
@if ($request->required_date)
<tr><td>We need it by</td><td>{{ $request->required_date->format('j F Y') }}</td></tr>
@endif
<tr><td>Deliver to</td><td>{{ config('procurement.email.store_address') }}</td></tr>
@if ($state === 'waiting')
<tr><td>Please answer by</td><td>{{ $day($answer['reply_by']) }}</td></tr>
@endif
</table>

@if ($state === 'closed')
<p class="info">We are no longer collecting prices for this. Thank you for your time.</p>
@else
@if ($sent)
<div class="done"><b>Thank you. We have your price.</b><br>
{{ $money($answer['net_price']) }} for 1 {{ $unit }}@if ($answer['discount_pct'] > 0) ({{ $money($answer['unit_price']) }} with {{ (float) $answer['discount_pct'] }}% off)@endif, so {{ $money($answer['net_price'] * (float) $request->quantity) }} for {{ $qty }}.<br>
First delivery: {{ $day($answer['delivery_date']) }}.</div>
<p class="muted">This is not an order yet. We will email you if we choose your offer.</p>
@elseif ($state === 'declined' && ! $problems)
<p class="done">Thank you for letting us know that you can't supply this.</p>
@endif

<details @if ($state === 'waiting' || $problems) open @endif>
<summary @if ($state === 'waiting') hidden @endif>Change my answer</summary>
<form method="post" action="{{ $action }}" novalidate>
<label for="unit_price">Your price for 1 {{ $unit }}, before GST (₹)</label>
<input id="unit_price" name="unit_price" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="45.50" value="{{ $values['unit_price'] ?? '' }}" required>
@isset($problems['unit_price'])<p class="wrong">{{ $problems['unit_price'] }}</p>@endisset
<label for="discount_pct">Discount in %, if you give one</label>
<input id="discount_pct" name="discount_pct" type="number" inputmode="decimal" min="0" max="90" step="0.01" placeholder="0" value="{{ $values['discount_pct'] ?? '' }}">
@isset($problems['discount_pct'])<p class="wrong">{{ $problems['discount_pct'] }}</p>@endisset
<label for="delivery_date">First day you can deliver all {{ $qty }}</label>
<input id="delivery_date" name="delivery_date" type="date" min="{{ $today }}" value="{{ $values['delivery_date'] ?? '' }}" required>
@isset($problems['delivery_date'])<p class="wrong">{{ $problems['delivery_date'] }}</p>@endisset
<label for="note">Anything else? (optional)</label>
<textarea id="note" name="note" rows="3" maxlength="500">{{ $values['note'] ?? '' }}</textarea>
@isset($problems['note'])<p class="wrong">{{ $problems['note'] }}</p>@endisset
<button class="send" name="answer" value="yes">Send my price</button>
<button class="plain" name="answer" value="no">We can't supply this</button>
</form>
</details>
@endif
</main>
</body>
</html>
