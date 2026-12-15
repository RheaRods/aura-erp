<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Auth\Models\AppUser;
use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatLog;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The optional chat log. The test database is an empty in-memory SQLite one, so the shared database is never touched.
 * The ai_chat_logs table is created here with the same columns as the real one.
 */
class ChatLogTest extends TestCase
{
    private const META = ['agent' => 'chatbot', 'model' => 'fake', 'fake' => true, 'generated_at' => '2026-12-05T06:00:00+00:00', 'duration_ms' => 5, 'dropped_statements' => 0];

    protected function setUp(): void
    {
        parent::setUp();
        config(['chatbot.agents.url' => 'http://agents.test', 'chatbot.agents.token' => 'secret']);

        Schema::dropIfExists('ai_chat_logs');
        Schema::create('ai_chat_logs', function ($t) {
            $t->increments('log_id');
            $t->integer('user_id');
            $t->text('query_text');
            $t->text('response_text')->nullable();
            $t->string('related_module')->nullable();
            $t->timestamp('created_at')->nullable()->useCurrent();
        });

        $this->signInAs('manager', 7);
    }

    private function signInAs(string $role, int $id): void
    {
        $user = new AppUser(['name' => 'Test', 'email' => 'test@example.com', 'role' => $role]);
        $user->user_id = $id;
        Sanctum::actingAs($user, ['*']);
    }

    private function plain(string $reply): void
    {
        Http::fake(['agents.test/chatbot/plan' => Http::response(['meta' => self::META, 'result' => ['tool' => null, 'reply' => $reply]])]);
    }

    private function stockTool(): ChatTool
    {
        return new class implements ChatTool
        {
            public function name(): string { return 'get_stock'; }
            public function description(): string { return 'Test.'; }
            public function parameters(): array { return ['type' => 'object', 'properties' => []]; }
            public function rules(): array { return []; }
            public function run(array $args): array { return ['items' => [['name' => 'Rice', 'current_stock' => 2]]]; }
        };
    }

    public function test_nothing_is_saved_unless_logging_is_turned_on(): void
    {
        $this->plain('Hello.');

        $this->postJson('/api/chatbot/message', ['message' => 'hi'])->assertOk();

        $this->assertSame(0, DB::table('ai_chat_logs')->count());
    }

    public function test_an_answered_question_is_saved_with_who_asked_and_the_area(): void
    {
        config(['chatbot.log_chats' => true]);
        $this->app->instance(ToolRegistry::class, new ToolRegistry([$this->stockTool()]));
        Http::fake([
            'agents.test/chatbot/plan' => Http::response(['meta' => self::META, 'result' => ['tool' => 'get_stock', 'args' => []]]),
            'agents.test/chatbot/compose' => Http::response(['meta' => self::META, 'result' => ['reply' => 'Rice is low.']]),
        ]);

        $this->postJson('/api/chatbot/message', ['message' => 'Which items are low on stock?'])->assertOk()->assertJson(['reply' => 'Rice is low.']);

        $row = DB::table('ai_chat_logs')->first();
        $this->assertSame(1, DB::table('ai_chat_logs')->count());
        $this->assertSame(7, (int) $row->user_id);
        $this->assertSame('Which items are low on stock?', $row->query_text);
        $this->assertSame('Rice is low.', $row->response_text);
        $this->assertSame('stock', $row->related_module);
        $this->assertNotNull($row->created_at);
    }

    public function test_a_question_with_no_tool_is_saved_as_general(): void
    {
        config(['chatbot.log_chats' => true]);
        $this->plain('Hello.');

        $this->postJson('/api/chatbot/message', ['message' => 'hi'])->assertOk();

        $this->assertSame('general', DB::table('ai_chat_logs')->value('related_module'));
    }

    public function test_a_refused_question_is_not_saved(): void
    {
        config(['chatbot.log_chats' => true]);
        $this->signInAs('staff', 8);
        Http::fake();

        $this->postJson('/api/chatbot/message', ['message' => 'hi'])->assertForbidden();

        $this->assertSame(0, DB::table('ai_chat_logs')->count());
    }

    public function test_a_failed_save_never_stops_the_answer_and_logs_no_content(): void
    {
        config(['chatbot.log_chats' => true]);
        Schema::drop('ai_chat_logs'); // saving will fail
        $this->plain('Hello.');
        Log::spy();

        $this->postJson('/api/chatbot/message', ['message' => 'my secret question'])->assertOk()->assertJson(['reply' => 'Hello.']);

        Log::shouldHaveReceived('warning')->withArgs(function ($message, $context) {
            return $message === 'chatbot.log_failed' && ! str_contains(json_encode($context), 'secret');
        })->once();
    }

    public function test_a_user_without_a_real_id_is_not_saved(): void
    {
        config(['chatbot.log_chats' => true]);

        app(ChatLog::class)->record(null, 'hi', ['reply' => 'Hello.', 'tools_used' => [], 'request_id' => 'abc']);

        $this->assertSame(0, DB::table('ai_chat_logs')->count());
    }

    public function test_the_area_comes_from_the_tool_that_answered(): void
    {
        $this->assertSame('suppliers', ChatLog::area(['get_suppliers']));
        $this->assertSame('purchase_orders', ChatLog::area(['get_purchase_orders']));
        $this->assertSame('stock', ChatLog::area(['get_stock']));
        $this->assertSame('navigation', ChatLog::area(['open_page']));
        $this->assertSame('general', ChatLog::area([]));
    }
}
