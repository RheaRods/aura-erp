<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // Each test builds its own tables: look again whether po_lines links lines to requests.
        \App\Modules\Procurement\Support\OrderRequests::forget();
    }
}
