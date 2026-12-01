<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * po_dispatch_attempts: each time a PO is sent to a supplier (rank 1, then the
 * fallbacks #2, #3), with its reply deadline, halfway reminder and outcome
 * (flow steps 9–13).
 *
 * Rollback: drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('po_dispatch_attempts', function (Blueprint $t) {
            $t->uuid('id')->primary()->default(DB::raw('gen_random_uuid()'));
            $t->uuid('po_id');
            $t->integer('supplier_id');
            $t->smallInteger('rank');
            $t->timestampTz('sent_at')->nullable();
            $t->timestampTz('deadline_at')->nullable();
            $t->timestampTz('reminder_sent_at')->nullable();
            $t->text('outcome')->default('pending'); // pending | confirmed | declined | timeout | cancelled
            // NOT NULL DEFAULT now(), full precision: same as the live tables
            $t->timestampTz('created_at', 6)->default(DB::raw('now()'));
            $t->timestampTz('updated_at', 6)->default(DB::raw('now()'));

            $t->foreign('po_id', 'po_dispatch_attempts_po_id_fkey')
                ->references('id')->on('purchase_orders')->cascadeOnDelete();
            $t->foreign('supplier_id', 'po_dispatch_attempts_supplier_id_fkey')
                ->references('supplier_id')->on('suppliers')->restrictOnDelete();

            $t->index('po_id', 'po_dispatch_attempts_po_id_idx');
            $t->index(['outcome', 'deadline_at'], 'po_dispatch_attempts_outcome_deadline_idx'); // timeout scanner
        });

        DB::statement("ALTER TABLE po_dispatch_attempts ADD CONSTRAINT po_dispatch_attempts_rank_check CHECK (rank BETWEEN 1 AND 3)");
        DB::statement("ALTER TABLE po_dispatch_attempts ADD CONSTRAINT po_dispatch_attempts_outcome_check CHECK (outcome IN ('pending', 'confirmed', 'declined', 'timeout', 'cancelled'))");
    }

    public function down(): void
    {
        Schema::dropIfExists('po_dispatch_attempts');
    }
};
