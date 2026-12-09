<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Services\PriceRequestService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Validator;

/**
 * Public page behind "Send your price" in the email. The signed link is the
 * supplier's only credential: it works for one supplier and one request, and
 * shows nothing about the other suppliers.
 */
class SupplierPriceController extends Controller
{
    private const FIELDS = ['unit_price', 'discount_pct', 'delivery_date', 'note'];

    public function show(Request $request, string $procurementRequest, string $supplier): Response
    {
        return $this->page($request, $procurementRequest, (int) $supplier);
    }

    public function store(Request $request, string $procurementRequest, string $supplier): Response
    {
        // The supplier acts here, not the staff member from .env.
        app()->instance(ActingUser::class, ActingUser::system());
        $input = array_map(fn ($x) => is_string($x) ? trim($x) : null, $request->only([...self::FIELDS, 'answer']));
        $input = array_map(fn ($x) => $x === '' ? null : $x, $input);
        $declined = ($input['answer'] ?? null) === 'no';

        $check = Validator::make($input, ['note' => ['nullable', 'max:500']] + ($declined ? [] : [
            'unit_price' => ['required', 'numeric', 'min:0.01', 'max:10000000'],
            'discount_pct' => ['nullable', 'numeric', 'min:0', 'max:90'],
            'delivery_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:'.self::today(), 'before:'.now()->addYear()->toDateString()],
        ]), [
            'unit_price.*' => 'Please enter your price, for example 45.50.',
            'discount_pct.*' => 'The discount must be between 0 and 90.',
            'delivery_date.*' => 'Please choose the first day you can deliver, from today on.',
            'note.*' => 'Please keep the message under 500 letters.',
        ]);
        if ($check->fails()) {
            return $this->page($request, $procurementRequest, (int) $supplier, $input, $check->errors()->toArray())->setStatusCode(422);
        }

        $service = app(PriceRequestService::class);
        try {
            $declined
                ? $service->priceDeclined($procurementRequest, (int) $supplier, $input['note'] ?? null)
                : $service->priceReceived($procurementRequest, (int) $supplier, (float) $input['unit_price'], (float) ($input['discount_pct'] ?? 0), $input['delivery_date'], $input['note'] ?? null);
        } catch (ProcurementException) {
            // Closed in the meantime: the page says so.
        }

        return $this->page($request, $procurementRequest, (int) $supplier);
    }

    private function page(Request $http, string $requestId, int $supplierId, array $input = [], array $errors = []): Response
    {
        $request = ProcurementRequest::query()->with('product')->findOrFail($requestId);
        $answer = PriceRequestService::answers($request->id)[$supplierId] ?? abort(404);

        return response()
            ->view('procurement::supplier-price', [
                'request' => $request,
                'answer' => $answer,
                'state' => $request->status === 'pending' ? $answer['status'] : 'closed',
                'product' => $request->product?->product_name ?? $request->product_name ?? $request->title,
                'unit' => ($request->product?->unit_of_measure ?? $request->unit_of_measure) ?: 'piece',
                'values' => $input + array_intersect_key($answer, array_flip(self::FIELDS)),
                'problems' => array_map(fn ($m) => $m[0], $errors),
                'today' => self::today(),
                'action' => $http->getRequestUri(),
            ])
            ->withHeaders([
                'Cache-Control' => 'no-store',
                'Referrer-Policy' => 'no-referrer', // the address contains the signature
                'X-Robots-Tag' => 'noindex',
                'X-Frame-Options' => 'DENY',
            ]);
    }

    private static function today(): string
    {
        return now(config('procurement.business_hours.timezone'))->toDateString();
    }
}
