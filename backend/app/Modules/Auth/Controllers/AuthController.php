<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Models\AppUser;
use App\Modules\Auth\Requests\LoginRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;

/**
 * Sign in, sign out, and "who am I".
 *
 * Tokens, not sessions: the live site runs on Vercel, where nothing is
 * remembered between requests, so the browser carries proof of who it is
 * on every call instead of the server holding a session.
 */
class AuthController extends Controller
{
    /** How long a sign-in lasts before the password is needed again. */
    private function tokenHours(): int
    {
        return max(1, (int) env('AUTH_TOKEN_HOURS', 12));
    }

    /** Roles allowed to sign in. Staff have no interface of their own yet. */
    private function allowedRoles(): array
    {
        $raw = (string) env('AUTH_LOGIN_ROLES', 'manager,admin');

        return array_values(array_filter(array_map('trim', explode(',', $raw))));
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $data = $request->validated();

        $user = AppUser::query()
            ->whereRaw('lower(email) = ?', [mb_strtolower($data['email'])])
            ->first();

        // One message for "no such email" and "wrong password" on purpose:
        // a different message for each would tell a stranger which of your
        // colleagues have accounts.
        $wrong = response()->json(
            ['message' => 'That email and password do not match.'],
            401
        );

        if (! $user || $user->password_hash === null || $user->password_hash === '') {
            return $wrong;
        }

        if (! Hash::check($data['password'], $user->password_hash)) {
            return $wrong;
        }

        if (! in_array($user->role, $this->allowedRoles(), true)) {
            return response()->json([
                'message' => 'This account does not have access to AURA yet. Ask an administrator.',
            ], 403);
        }

        // One token per sign-in, so signing out of one computer does not
        // sign you out of the others. It expires on its own, so a token
        // copied out of a browser does not work forever.
        $token = $user->createToken(
            'aura-'.$request->ip(),
            ['*'],
            now()->addHours($this->tokenHours())
        )->plainTextToken;

        Log::info('[auth] signed in', ['user_id' => $user->user_id, 'role' => $user->role]);

        return response()->json([
            'token' => $token,
            'user' => $user->toPublicArray(),
            'expires_in_hours' => $this->tokenHours(),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var AppUser $user */
        $user = $request->user();

        return response()->json(['user' => $user->toPublicArray()]);
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()?->currentAccessToken();

        // Delete only the token this browser used, never all of them.
        if ($token !== null && method_exists($token, 'delete')) {
            $token->delete();
        }

        return response()->json(['message' => 'Signed out.']);
    }
}