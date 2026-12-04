<?php

namespace App\Modules\Inventory\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Inventory\Services\InventoryMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InventoryController extends Controller
{
    /**
     * GET /api/inventory/items : every product in item_master with its current stock.
     *
     * Stock = quantity_available of ACTIVE batches that have not expired
     * (a batch with no expiry date counts). Read only.
     */
    public function items(): JsonResponse
    {
        $today = now()->toDateString();

        $stock = DB::table('inventory_batches')
            ->where('status', 'active')
            ->where('quantity_available', '>', 0)
            ->where(fn ($q) => $q->whereNull('expiry_date')->orWhereDate('expiry_date', '>=', $today))
            ->groupBy('product_id')
            ->selectRaw('product_id, SUM(quantity_available) AS available, SUM(quantity_available * unit_cost) AS cost_value, MIN(expiry_date) AS next_expiry')
            ->get()
            ->keyBy('product_id');

        $items = DB::table('item_master')
            ->orderBy('product_id')
            ->get()
            ->map(fn ($row) => InventoryMapper::item((array) $row, isset($stock[$row->product_id]) ? (array) $stock[$row->product_id] : null))
            ->all();

        return response()->json(['count' => count($items), 'as_of' => $today, 'items' => $items]);
    }

    /**
     * POST /api/inventory/items : add a product to Item Master, with optional opening stock.
     * Writes item_master and, only if opening stock > 0, one inventory_batches row AND one
     * matching stock_ledger row - all in one transaction, so the two stock tables cannot drift apart.
     * Nothing is invented: SKU, name, category and price come from the person.
     */
    public function store(Request $request): JsonResponse
    {
        $d = $request->validate([
            'sku' => ['required', 'string', 'max:50'],
            'product_name' => ['required', 'string', 'max:150'],
            'category' => ['required', 'string', 'max:60'],
            'brand' => ['nullable', 'string', 'max:80'],
            'unit_of_measure' => ['sometimes', 'string', 'max:20'],
            'selling_price' => ['required', 'numeric', 'min:0', 'max:10000000'],
            'reorder_level' => ['required', 'integer', 'min:0', 'max:1000000'],
            'initial_stock' => ['sometimes', 'integer', 'min:0', 'max:1000000'],
            'unit_cost' => ['sometimes', 'numeric', 'min:0', 'max:10000000'],
            'expiry_date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after:today'],
        ]);

        if (DB::table('item_master')->whereRaw('LOWER(sku) = ?', [mb_strtolower(trim($d['sku']))])->exists()) {
            return response()->json(['message' => 'A product with this SKU already exists.'], 409);
        }

        $stock = (int) ($d['initial_stock'] ?? 0);
        $now = now()->utc()->format('Y-m-d H:i:s');

        $productId = DB::transaction(function () use ($d, $stock, $now) {
            $id = (int) DB::table('item_master')->insertGetId([
                'sku' => trim($d['sku']),
                'product_name' => trim($d['product_name']),
                'category' => $d['category'],
                'brand' => $d['brand'] ?? null,
                'unit_of_measure' => $d['unit_of_measure'] ?? 'pcs',
                'selling_price' => $d['selling_price'],
                'reorder_level' => $d['reorder_level'],
                'status' => 'active',
                'created_at' => $now,
            ], 'product_id');

            if ($stock > 0) {
                $batchNumber = 'OPEN-'.$id.'-'.now()->format('Ymd');

                DB::table('inventory_batches')->insert([
                    'product_id' => $id,
                    'batch_number' => $batchNumber,
                    'expiry_date' => $d['expiry_date'] ?? null,
                    'quantity_received' => $stock,
                    'quantity_available' => $stock,
                    'unit_cost' => $d['unit_cost'] ?? 0,
                    'received_date' => now()->toDateString(),
                    'status' => 'active',
                ]);

                // Every stock movement must also appear in the ledger, in the SAME transaction,
                // so inventory_batches and stock_ledger can never disagree.
                // OPENING_STOCK is the type the existing 50 seeded products already use.
                // ledger_id is left out on purpose: the column fills itself from its sequence.
                DB::table('stock_ledger')->insert([
                    'product_id' => $id,
                    'transaction_type' => 'OPENING_STOCK',
                    'qty' => $stock,
                    'current_stock' => $stock,   // brand new product, so the opening stock IS the balance
                    'batch_number' => $batchNumber,
                    'transaction_date' => $now,
                    'remarks' => 'Opening stock entered on the Inventory page',
                ]);
            }

            return $id;
        });

        return response()->json(['product_id' => $productId, 'message' => 'Product saved.'], 201);
    }
}