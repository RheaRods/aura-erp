<?php

namespace App\Modules\Chatbot\Support;

/**
 * The pages of the store app that a chat answer may offer as a button.
 *
 * This list is the only source of buttons: the AI never writes a page or a link,
 * it can only lead to a key listed here. "page" and "tab" use the same ids as the
 * app's menu and the Procurement tabs (frontend/src/App.jsx and ProcurementPage.jsx).
 * "chat" says whether the assistant can answer questions from that page's data yet.
 */
final class PageCatalog
{
    /** key => [label, page, tab, chat] */
    private const PAGES = [
        'dashboard' => ['Dashboard', 'dashboard', null, false],
        'inventory' => ['Inventory', 'inventory', null, false],
        'sales' => ['Sales & POS', 'sales', null, false],
        'accounts' => ['Accounts / Invoices', 'accounts', null, false],
        'procurement' => ['Procurement', 'procurement', null, false],
        'requests' => ['Procurement requests', 'procurement', 'requests', false],
        'vendor_ranking' => ['Vendor Ranking', 'procurement', 'ranking', false],
        'purchase_orders' => ['Purchase Orders', 'procurement', 'orders', true],
        'deliveries' => ['Deliveries & Receipts', 'procurement', 'deliveries', true],
        'suppliers' => ['Suppliers', 'procurement', 'suppliers', true],
        'approvals' => ['Approvals & Audit', 'procurement', 'approvals', false],
    ];

    private const MAX_BUTTONS = 3;

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::PAGES);
    }

    public static function label(string $key): ?string
    {
        return self::PAGES[$key][0] ?? null;
    }

    /** Can the assistant answer questions from this page's data yet? */
    public static function chatCanRead(string $key): bool
    {
        return self::PAGES[$key][3] ?? false;
    }

    /**
     * Turns page keys into buttons. Unknown keys are dropped, repeats are removed and at most three are kept.
     *
     * @param  list<string>  $keys
     * @return list<array{type: string, label: string, page: string, tab: ?string}>
     */
    public static function buttons(array $keys): array
    {
        $buttons = [];
        foreach (array_unique($keys) as $key) {
            if (! is_string($key) || ! isset(self::PAGES[$key])) {
                continue;
            }
            [$label, $page, $tab] = self::PAGES[$key];
            $buttons[] = ['type' => 'open_page', 'label' => 'Open '.$label, 'page' => $page, 'tab' => $tab];
            if (count($buttons) === self::MAX_BUTTONS) {
                break;
            }
        }

        return $buttons;
    }
}
