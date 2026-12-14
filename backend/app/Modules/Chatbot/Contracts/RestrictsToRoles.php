<?php

namespace App\Modules\Chatbot\Contracts;

/**
 * Optional, for a tool that only some roles may use (for example sales figures: admin only).
 *
 * A tool that does not implement this is open to everyone who may use the assistant at all
 * (config chatbot.allowed_roles). A tool that does is hidden from the AI for other roles, and
 * refused again when it would run, so the AI cannot reach it even if it asks for it by name.
 */
interface RestrictsToRoles
{
    /** @return list<string> roles as stored in users.role: admin, manager, staff */
    public function allowedRoles(): array;
}
