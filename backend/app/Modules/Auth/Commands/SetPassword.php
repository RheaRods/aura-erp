<?php

namespace App\Modules\Auth\Commands;

use App\Modules\Auth\Models\AppUser;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

/**
 * Sets a person's password by typing it into the terminal.
 *
 *   php artisan auth:set-password manager@aura.com
 *   php artisan auth:set-password 1 --email=rhea@aura.com
 *
 * The password is never written to a file, so it cannot reach GitHub.
 * The second form also fills in a missing email, which user_id 1 needs.
 */
class SetPassword extends Command
{
    protected $signature = 'auth:set-password
                            {user : email address, or the numeric user_id}
                            {--email= : also set this email address on the row}';

    protected $description = 'Set an AURA sign-in password (typed, never stored in a file)';

    public function handle(): int
    {
        $who = (string) $this->argument('user');

        $user = ctype_digit($who)
            ? AppUser::query()->find((int) $who)
            : AppUser::query()->whereRaw('lower(email) = ?', [mb_strtolower($who)])->first();

        if (! $user) {
            $this->error('No such person in the users table: '.$who);

            return self::FAILURE;
        }

        if ($newEmail = $this->option('email')) {
            if (! filter_var($newEmail, FILTER_VALIDATE_EMAIL)) {
                $this->error('That is not a valid email address.');

                return self::FAILURE;
            }
            $user->email = $newEmail;
        }

        if ($user->email === null || $user->email === '') {
            $this->error('This person has no email address. Add one with --email=');

            return self::FAILURE;
        }

        $this->line('Setting the password for '.$user->name.' ('.$user->email.', '.$user->role.')');

        $password = (string) $this->secret('New password (at least 10 characters)');

        if (mb_strlen($password) < 10) {
            $this->error('Too short. Use at least 10 characters.');

            return self::FAILURE;
        }

        if ($password !== (string) $this->secret('Type it again')) {
            $this->error('The two did not match. Nothing was changed.');

            return self::FAILURE;
        }

        $user->password_hash = Hash::make($password);
        $user->save();

        $this->info('Done. '.$user->email.' can now sign in.');

        return self::SUCCESS;
    }
}