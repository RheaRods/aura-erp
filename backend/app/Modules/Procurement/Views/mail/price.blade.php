<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:24px">
@if ($testFor)
<p style="margin:0 0 16px;padding:10px;background:#fef3c7;border-radius:6px;font-size:13px">Test email. In real use it would go to {{ $testFor }}.</p>
@endif
<div>{!! nl2br(e($before)) !!}</div>
<p style="margin:24px 0">
<a href="{{ $priceUrl }}" style="display:inline-block;padding:12px 20px;background:#5546e0;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold">Send your price</a>
</p>
<div>{!! nl2br(e($after)) !!}</div>
</div>
</body>
</html>
