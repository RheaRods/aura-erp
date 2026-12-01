<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * Delivery review on each goods receipt (flow step 15): condition, damaged
 * quantity, wrong brand, manager rating and comments. Feeds supplier
 * performance history and the Supplier Performance agent's red/green flags.
 * All columns are nullable or defaulted, so existing rows stay valid.
 *
 * Rollback: drops the constraints and columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('goods_receipts', function (Blueprint $t) {
            $t->text('condition')->nullable();              // good | partially_damaged | damaged
            $t->decimal('damaged_qty', 12, 2)->default(0);
            $t->boolean('wrong_brand')->default(false);
            $t->smallInteger('rating')->nullable();         // 1..5, manager rating
            $t->text('review_comments')->nullable();
        });

        DB::statement("ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_condition_check CHECK (condition IS NULL OR condition IN ('good', 'partially_damaged', 'damaged'))");
        DB::statement('ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_damaged_qty_check CHECK (damaged_qty >= 0)');
        DB::statement('ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_rating_check CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)');
    }

    public function down(): void
    {
        foreach (['goods_receipts_rating_check', 'goods_receipts_damaged_qty_check', 'goods_receipts_condition_check'] as $name) {
            DB::statement("ALTER TABLE goods_receipts DROP CONSTRAINT IF EXISTS {$name}");
        }
        Schema::table('goods_receipts', function (Blueprint $t) {
            $t->dropColumn(['condition', 'damaged_qty', 'wrong_brand', 'rating', 'review_comments']);
        });
    }
};
