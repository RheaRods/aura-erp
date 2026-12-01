<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * vendor_responses: every reply a supplier gives to a PO, whether via the
 * signed email button, a typed email (classified by the Email agent), or
 * recorded by hand. Counter-offers and partial quantities live here.
 *
 * Rollback: drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_responses', function (Blueprint $t) {
            $t->uuid('id')->primary()->default(DB::raw('gen_random_uuid()'));
            $t->uuid('po_id');
            $t->integer('supplier_id');
            $t->text('channel');                       // button | email | manual
            $t->text('raw_text')->nullable();          // typed email body, if any
            $t->text('intent');                        // confirm | decline | counter | partial | question
            $t->decimal('counter_price', 12, 2)->nullable();
            $t->decimal('counter_qty', 12, 2)->nullable();
            $t->decimal('confidence', 4, 3)->nullable(); // classifier confidence 0..1 (email channel)
            $t->uuid('handled_by')->nullable();
            $t->timestampTz('handled_at')->nullable();
            $t->timestampTz('received_at')->useCurrent();
            // NOT NULL DEFAULT now(), full precision: same as the live tables
            $t->timestampTz('created_at', 6)->default(DB::raw('now()'));
            $t->timestampTz('updated_at', 6)->default(DB::raw('now()'));

            $t->foreign('po_id', 'vendor_responses_po_id_fkey')
                ->references('id')->on('purchase_orders')->cascadeOnDelete();
            $t->foreign('supplier_id', 'vendor_responses_supplier_id_fkey')
                ->references('supplier_id')->on('suppliers')->restrictOnDelete();
            $t->foreign('handled_by', 'vendor_responses_handled_by_fkey')
                ->references('id')->on('user_profiles');

            $t->index('po_id', 'vendor_responses_po_id_idx');
        });

        DB::statement("ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_channel_check CHECK (channel IN ('button', 'email', 'manual'))");
        DB::statement("ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_intent_check CHECK (intent IN ('confirm', 'decline', 'counter', 'partial', 'question'))");
        DB::statement('ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_counter_price_check CHECK (counter_price IS NULL OR counter_price >= 0)');
        DB::statement('ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_counter_qty_check CHECK (counter_qty IS NULL OR counter_qty > 0)');
        DB::statement('ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_confidence_check CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))');
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_responses');
    }
};
