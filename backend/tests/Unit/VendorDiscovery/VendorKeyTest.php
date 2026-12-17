<?php

namespace Tests\Unit\VendorDiscovery;

use App\Modules\VendorDiscovery\Services\VendorKey;
use App\Modules\VendorDiscovery\Support\GoaTowns;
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

    public function test_phone_is_compared_by_its_last_ten_digits(): void
    {
        $this->assertSame('9876543210', VendorKey::phone('+91 98765 43210'));
        $this->assertSame(VendorKey::phone('098765-43210'), VendorKey::phone('98765 43210'));
        $this->assertSame('', VendorKey::phone('12345'));
        $this->assertSame('', VendorKey::phone(null));
    }

    public function test_marketplaces_are_recognised(): void
    {
        $this->assertTrue(VendorKey::isMarketplace('indiamart.com'));
        $this->assertTrue(VendorKey::isMarketplace('saibakers.indiamart.com'));
        $this->assertFalse(VendorKey::isMarketplace('goafoods.example'));
        $this->assertFalse(VendorKey::isMarketplace(null));
    }

    public function test_goa_towns_give_coordinates_or_null(): void
    {
        $this->assertSame([15.273, 73.958], GoaTowns::coordinates(' Margao '));
        $this->assertNotNull(GoaTowns::coordinates('Karwar'));
        $this->assertNull(GoaTowns::coordinates('Atlantis'));
        $this->assertNull(GoaTowns::coordinates(null));
    }
}
