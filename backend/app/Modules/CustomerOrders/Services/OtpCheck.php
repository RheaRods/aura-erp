<?php

namespace App\Modules\CustomerOrders\Services;

/**
 * Checks the 6-digit sign-in code. Test mode only, for now: there is no SMS
 * provider, so the one accepted code is B2C_TEST_OTP from the backend's own
 * .env. Nothing is stored and nothing is sent.
 *
 * When a real SMS provider is agreed, this class is the only thing that
 * changes (it would then need a table for the codes: a new SQL proposal).
 */
class OtpCheck
{
    /** Sign-in works only on a machine that has a test code, and never in production. */
    public function available(): bool
    {
        return $this->testCode() !== null && ! app()->environment('production');
    }

    public function matches(string $otp): bool
    {
        $code = $this->testCode();

        return $code !== null && $this->available() && hash_equals($code, $otp);
    }

    private function testCode(): ?string
    {
        $code = trim((string) config('customer_orders.test_otp'));

        return preg_match('/^\d{6}$/', $code) === 1 ? $code : null;
    }
}
