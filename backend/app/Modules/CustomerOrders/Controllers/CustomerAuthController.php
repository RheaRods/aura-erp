<?php

namespace App\Modules\CustomerOrders\Controllers;

use App\Modules\CustomerOrders\Models\Customer;
use App\Modules\CustomerOrders\Requests\PhoneRequest;
use App\Modules\CustomerOrders\Requests\UpdateProfileRequest;
use App\Modules\CustomerOrders\Requests\VerifyOtpRequest;
use App\Modules\CustomerOrders\Services\OtpCheck;
use App\Modules\CustomerOrders\Support\ApiError;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Customer sign-in with a phone number and a 6-digit code, and the customer's own details.
 *
 * Writes only:
 *   customers               INSERT (phone, otp_verified) the first time a number signs in;
 *                           UPDATE otp_verified, name, address of that customer's own row
 *   personal_access_tokens  INSERT on sign-in, DELETE on sign-out (customer tokens only)
 */
class CustomerAuthController extends Controller
{
    public function __construct(private readonly OtpCheck $otp) {}

    public function requestOtp(PhoneRequest $request): JsonResponse
    {
        $phone = $request->validated('phone');

        if ($tooMany = $this->tooManyTries('request', $phone)) {
            return $tooMany;
        }
        if (! $this->otp->available()) {
            return $this->signInOff();
        }

        // Test mode: no SMS is sent. The code is the test code told in person.
        return response()->json(['sent' => true]);
    }

    public function verifyOtp(VerifyOtpRequest $request): JsonResponse
    {
        $v = $request->validated();
        $phone = $v['phone'];

        if ($tooMany = $this->tooManyTries('verify', $phone)) {
            return $tooMany;
        }
        if (! $this->otp->available()) {
            return $this->signInOff();
        }
        if (! $this->otp->matches($v['otp'])) {
            return ApiError::field('otp', 'That code is not right. Check it and try again.', 'wrong_code');
        }

        [$customer, $isNew] = $this->findOrCreate($phone);

        if (! $customer->otp_verified) {
            $customer->forceFill(['otp_verified' => true])->save();
        }

        // Tidy up: this customer's tokens that have already run out.
        $customer->tokens()->where('expires_at', '<', now())->delete();

        $token = $customer->createToken(
            trim((string) ($v['device_name'] ?? '')) ?: 'aura-customer-app',
            ['*'],
            now()->addDays((int) config('customer_orders.token_days', 30)),
        )->plainTextToken;

        RateLimiter::clear($this->limitKey('verify', $phone));
        Log::info('[b2c] customer signed in', ['customer_id' => $customer->customer_id, 'is_new' => $isNew]);

        return response()->json([
            'token' => $token,
            'customer' => $customer->toPublicArray(),
            'is_new' => $isNew,
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['customer' => $this->customer($request)->toPublicArray()]);
    }

    public function updateMe(UpdateProfileRequest $request): JsonResponse
    {
        $customer = $this->customer($request);
        $changes = array_intersect_key($request->validated(), array_flip(['name', 'address']));

        if ($changes !== []) {
            $customer->forceFill($changes)->save();
        }

        return response()->json(['customer' => $customer->fresh()->toPublicArray()]);
    }

    public function logout(Request $request): Response
    {
        // Only the token this phone used: signing out here keeps other phones signed in.
        $token = $this->customer($request)->currentAccessToken();
        if ($token !== null && method_exists($token, 'delete')) {
            $token->delete();
        }

        return response()->noContent();
    }

    /** @return array{0: Customer, 1: bool} the customer, and whether the row was just made */
    private function findOrCreate(string $phone): array
    {
        $existing = Customer::query()->where('phone', $phone)->first();
        if ($existing !== null) {
            return [$existing, false];
        }

        try {
            return [Customer::query()->create(['phone' => $phone, 'otp_verified' => true]), true];
        } catch (UniqueConstraintViolationException) {
            // The same number signed in twice at once: the other request made the row.
            return [Customer::query()->where('phone', $phone)->firstOrFail(), false];
        }
    }

    private function customer(Request $request): Customer
    {
        /** @var Customer */
        return $request->user();
    }

    private function limitKey(string $step, string $phone): string
    {
        return "b2c-otp-{$step}:{$phone}";
    }

    private function tooManyTries(string $step, string $phone): ?JsonResponse
    {
        $key = $this->limitKey($step, $phone);
        $max = (int) config('customer_orders.otp_tries_per_minute', 5);

        if (RateLimiter::tooManyAttempts($key, $max)) {
            return ApiError::make(429, 'too_many_tries', 'Too many tries. Try again in a minute.');
        }
        RateLimiter::hit($key, 60);

        return null;
    }

    private function signInOff(): JsonResponse
    {
        return ApiError::make(503, 'sign_in_unavailable', 'Sign-in is not open yet. Please try again later.');
    }
}
