<?php

namespace Tests\Unit\VendorDiscovery;

use App\Modules\VendorDiscovery\Services\VendorKey;
use PHPUnit\Framework\TestCase;

class VendorKeyTest extends TestCase
{
    public function test_domain_is_normalised(): void
    {
        $this->assertSame('example.com', VendorKey::domain('https://www.Example.com/a?b=1'));
        $this->assertSame('example.com', VendorKey::domain('Example.com'));
        $this->assertNull(VendorKey::domain('not a url'));
        $this->assertNull(VendorKey::domain(null));
        $this->assertNull(VendorKey::domain('   '));
    }

    public function test_name_ignores_legal_words_and_punctuation(): void
    {
        $this->assertSame(VendorKey::name('goa foods'), VendorKey::name('Goa Foods Pvt. Ltd.'));
        $this->assertSame('', VendorKey::name(null));
        $this->assertNotSame(VendorKey::name('Goa Foods'), VendorKey::name('Verna Foods'));
    }
}
