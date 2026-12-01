<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * procurement_shortlists: the top 3 suppliers for a request (flow steps 5–7).
 * Filled by the AI (Vendor Selection agent) or by hand; the manager approves
 * the list once. scores holds a snapshot of the code scores at ranking time.
 *
 * Rollback: drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('procurement_shortlists', function (Blueprint $t) {
            $t->uuid('id')->primary()->default(DB::raw('gen_random_uuid()'));
            $t->uuid('request_id');
            $t->integer('supplier_id');
            $t->smallInteger('rank');
            $t->jsonb('scores')->nullable();          // snapshot: price, lead time, on-time %, quality, distance, composite, confidence
            $t->text('source')->default('manual');    // ai | manual
            $t->text('status')->default('proposed');  // proposed | approved | rejected
            $t->text('notes')->nullable();
            $t->uuid('created_by')->nullable();
            $t->uuid('approved_by')->nullable();
            $t->timestampTz('approved_at')->nullable();
            $t->text('decision_comment')->nullable();
            // NOT NULL DEFAULT now(), full precision: same as the live tables
            $t->timestampTz('created_at', 6)->default(DB::raw('now()'));
            $t->timestampTz('updated_at', 6)->default(DB::raw('now()'));

            $t->foreign('request_id', 'procurement_shortlists_request_id_fkey')
                ->references('id')->on('procurement_requests')->cascadeOnDelete();
            $t->foreign('supplier_id', 'procurement_shortlists_supplier_id_fkey')
                ->references('supplier_id')->on('suppliers')->restrictOnDelete();
            $t->foreign('created_by', 'procurement_shortlists_created_by_fkey')
                ->references('id')->on('user_profiles');
            $t->foreign('approved_by', 'procurement_shortlists_approved_by_fkey')
                ->references('id')->on('user_profiles');

            $t->unique(['request_id', 'rank'], 'procurement_shortlists_request_rank_key');
            $t->unique(['request_id', 'supplier_id'], 'procurement_shortlists_request_supplier_key');
            $t->index('supplier_id', 'procurement_shortlists_supplier_id_idx');
        });

        DB::statement("ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_rank_check CHECK (rank BETWEEN 1 AND 3)");
        DB::statement("ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_source_check CHECK (source IN ('ai', 'manual'))");
        DB::statement("ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_status_check CHECK (status IN ('proposed', 'approved', 'rejected'))");
    }

    public function down(): void
    {
        Schema::dropIfExists('procurement_shortlists');
    }
};
