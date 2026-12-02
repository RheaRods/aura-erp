@if ($testFor)
Test email. In real use it would go to {!! $testFor !!}.

@endif
{!! $before !!}

Confirm the order: {!! $confirmUrl !!}

Can't supply: {!! $declineUrl !!}

{!! $after !!}
