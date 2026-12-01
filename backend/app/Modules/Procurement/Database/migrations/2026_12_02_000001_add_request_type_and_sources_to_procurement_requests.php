<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * P2a. PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * Two request types, fed by Tanvi's forecasting module:
 *  - reorder:  an existing item_master product (from ai_recommendations, which has product_id)
 *  - new_item: a product never stocked (from inventory_opportunities, product_name only)
 *
 * Adds to procurement_requests (procurement's own table only):
 *  - request_type text NOT NULL DEFAULT 'reorder', CHECK IN (reorder, new_item).
 *    Existing rows become 'reorder'.
 *  - source_recommendation_id integer -> ai_recommendations(recommend_id)
 *  - source_opportunity_id   integer -> inventory_opportunities(opportunity_id)
 *    Both nullable, ON DELETE SET NULL: deleting a forecast row in Tanvi's
 *    module is never blocked; the request just loses the link.
 *  - category, brand, unit_of_measure (text, nullable): describe a new item
 *    that has no item_master row yet.
 * product_id stays nullable (new items have none).
 *
 * Rollback: drops exactly these columns, constraints and indexes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('procurement_requests', function (Blueprint $t) {
            $t->text('request_type')->default('reorder');
            $t->integer('source_recommendation_id')->nullable();
            $t->integer('source_opportunity_id')->nullable();
            $t->text('category')->nullable();
            $t->text('brand')->nullable();
            $t->text('unit_of_measure')->nullable();

            $t->foreign('source_recommendation_id', 'procurement_requests_source_recommendation_id_fkey')
                ->references('recommend_id')->on('ai_recommendations')->nullOnDelete();
            $t->foreign('source_opportunity_id', 'procurement_requests_source_opportunity_id_fkey')
                ->references('opportunity_id')->on('inventory_opportunities')->nullOnDelete();

            $t->index('request_type', 'procurement_requests_request_type_idx');
            $t->index('source_recommendation_id', 'procurement_requests_source_recommendation_id_idx');
            $t->index('source_opportunity_id', 'procurement_requests_source_opportunity_id_idx');
        });

        DB::statement("ALTER TABLE procurement_requests ADD CONSTRAINT procurement_requests_request_type_check CHECK (request_type IN ('reorder', 'new_item'))");
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE procurement_requests DROP CONSTRAINT IF EXISTS procurement_requests_request_type_check');

        Schema::table('procurement_requests', function (Blueprint $t) {
            $t->dropForeign('procurement_requests_source_recommendation_id_fkey');
            $t->dropForeign('procurement_requests_source_opportunity_id_fkey');
            $t->dropIndex('procurement_requests_request_type_idx');
            $t->dropIndex('procurement_requests_source_recommendation_id_idx');
            $t->dropIndex('procurement_requests_source_opportunity_id_idx');
            $t->dropColumn(['request_type', 'source_recommendation_id', 'source_opportunity_id', 'category', 'brand', 'unit_of_measure']);
        });
    }
};
