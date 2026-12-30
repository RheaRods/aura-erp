<?php

namespace App\Modules\CustomerOrders\Controllers;

use App\Modules\CustomerOrders\Models\Customer;
use App\Modules\CustomerOrders\Requests\CancelOrderRequest;
use App\Modules\CustomerOrders\Requests\PageRequest;
use App\Modules\CustomerOrders\Requests\PlaceOrderRequest;
use App\Modules\CustomerOrders\Services\CancelOrder;
use App\Modules\CustomerOrders\Services\OrderView;
use App\Modules\CustomerOrders\Services\PlaceOrder;
use App\Modules\CustomerOrders\Support\ApiError;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/** The customer's own orders: place, list, one, cancel. A customer only ever sees their own. */
class OrderController extends Controller
{
    public const PER_PAGE = 20;

    public function __construct(private readonly OrderView $view) {}

    public function store(PlaceOrderRequest $request, PlaceOrder $place): JsonResponse
    {
        $customer = $this->customer($request);
        [$order, $isNew] = $place->handle($customer, $request->validated());

        if ($isNew) {
            Log::info('[b2c] order placed', ['order_id' => $order->order_id, 'customer_id' => $customer->customer_id]);
        }

        // 201 the first time; 200 with the same order when the app retries the same client_ref.
        return response()->json(['order' => $this->view->full($order)], $isNew ? 201 : 200);
    }

    public function index(PageRequest $request): JsonResponse
    {
        $page = (int) ($request->validated()['page'] ?? 1);
        $q = DB::table('customer_orders')->where('customer_id', $this->customer($request)->customer_id);
        $total = (clone $q)->count();

        $orders = $q->orderByDesc('created_at')
            ->orderByDesc('order_id')
            ->offset(($page - 1) * self::PER_PAGE)
            ->limit(self::PER_PAGE)
            ->get();

        return response()->json([
            'data' => $orders->map(fn ($o) => $this->view->summary($o))->all(),
            'meta' => ['page' => $page, 'per_page' => self::PER_PAGE, 'total' => $total],
        ]);
    }

    public function show(Request $request, int $orderId): JsonResponse
    {
        $order = DB::table('customer_orders')
            ->where('order_id', $orderId)
            ->where('customer_id', $this->customer($request)->customer_id)
            ->first();

        if ($order === null) {
            return ApiError::make(404, 'not_found', 'We could not find that order.');
        }

        return response()->json(['order' => $this->view->full($order)]);
    }

    public function cancel(CancelOrderRequest $request, int $orderId, CancelOrder $cancel): JsonResponse
    {
        $order = $cancel->handle($this->customer($request), $orderId, $request->validated()['reason'] ?? null);

        return response()->json(['order' => $this->view->full($order)]);
    }

    private function customer(Request $request): Customer
    {
        /** @var Customer */
        return $request->user();
    }
}
