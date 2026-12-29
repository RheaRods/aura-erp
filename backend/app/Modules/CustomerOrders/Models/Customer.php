<?php

namespace App\Modules\CustomerOrders\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * A shopper using the customer app. Reads the existing `customers` table:
 * customer_id, phone (unique, 10 digits), otp_verified, name, address, created_at.
 * No password: customers sign in with a one-time code sent to their phone.
 */
class Customer extends Authenticatable
{
    use HasApiTokens;

    protected $table = 'customers';

    protected $primaryKey = 'customer_id';

    public $timestamps = false; // created_at only, filled by the database

    protected $fillable = ['phone', 'name', 'address', 'otp_verified'];

    protected function casts(): array
    {
        return ['otp_verified' => 'boolean'];
    }

    /** There is no password. Laravel asks for one; there is never anything to check. */
    public function getAuthPassword(): string
    {
        return '';
    }

    /** What the app may see, exactly as the contract writes it. */
    public function toPublicArray(): array
    {
        return [
            'customer_id' => $this->customer_id,
            'phone' => $this->phone,
            'name' => $this->name,
            'address' => $this->address,
        ];
    }
}
