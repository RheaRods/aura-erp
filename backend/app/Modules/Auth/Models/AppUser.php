<?php

namespace App\Modules\Auth\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * The people who can sign in to AURA.
 *
 * Reads the real `users` table, which does not look like Laravel expects:
 *   - the key is `user_id`, not `id`
 *   - the password lives in `password_hash`, not `password`
 *   - `role` is a database enum: admin | manager | staff
 *
 * App\Models\User is untouched Laravel scaffolding and is left alone,
 * so nothing that Rhea or Tanvi might add to it can collide with login.
 */
class AppUser extends Authenticatable
{
    use HasApiTokens;

    protected $table = 'users';

    protected $primaryKey = 'user_id';

    public $timestamps = false; // the table has created_at but no updated_at

    protected $fillable = ['name', 'email', 'role'];

    protected $hidden = ['password_hash'];

    /**
     * Tell Laravel where the password is.
     * Without this it looks for a `password` column and every login fails.
     */
    public function getAuthPassword(): string
    {
        return (string) $this->password_hash;
    }

    /**
     * No 'hashed' cast on password_hash on purpose.
     *
     * The existing hashes start $2a$ (written by something other than PHP).
     * password_verify() reads them fine, so logins work. But if Laravel
     * re-hashed on save it would write $2y$ and you'd end up with two
     * formats in one column. Hashing stays explicit, in the command below.
     */
    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }

    public function isManager(): bool
    {
        return $this->role === 'manager';
    }

    /** What the frontend is allowed to see about the signed-in person. */
    public function toPublicArray(): array
    {
        return [
            'id'    => $this->user_id,
            'name'  => $this->name,
            'email' => $this->email,
            'role'  => $this->role,
        ];
    }
}