<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Support\ChatbotException;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Tests\TestCase;

/** ChatbotException: safe JSON for the client, useful diagnostics for the server. No DB. */
class ChatbotExceptionTest extends TestCase
{
    public function test_it_renders_a_safe_message_with_the_right_status(): void
    {
        $r = (new ChatbotException('Nope.', 403, 'role_not_allowed'))->render();

        $this->assertSame(403, $r->getStatusCode());
        $this->assertSame(['message' => 'Nope.', 'code' => 'role_not_allowed'], $r->getData(true));
    }

    public function test_the_original_cause_is_kept(): void
    {
        $root = new RuntimeException('root cause');

        $this->assertSame($root, ChatbotException::unavailable('x', $root)->getPrevious());
        $this->assertSame($root, ChatbotException::unusable($root)->getPrevious());
    }

    public function test_a_client_error_is_reported_quietly(): void
    {
        Log::spy();

        $this->assertTrue((new ChatbotException('x', 403, 'role_not_allowed'))->report());

        Log::shouldHaveReceived('info')->once();
        Log::shouldNotHaveReceived('error');
    }

    public function test_a_server_error_is_reported_with_the_exception_and_its_cause(): void
    {
        Log::spy();
        $e = ChatbotException::unavailable('x', new RuntimeException('root cause'));

        $this->assertTrue($e->report());

        Log::shouldHaveReceived('error')->once()->withArgs(
            fn ($message, $context) => str_contains($message, 'ai_unavailable') && $context['status'] === 503 && $context['exception'] === $e
        );
    }

    public function test_laravel_calls_this_report_method(): void
    {
        Log::spy();

        app(ExceptionHandler::class)->report(ChatbotException::unusable());

        Log::shouldHaveReceived('error')->once();
    }
}
