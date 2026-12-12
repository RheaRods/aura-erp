import React from 'react';
import ChatWidget from './ChatWidget';
import { openAction } from './actionRoutes';

// Drop this into the MANAGER dashboard. Works for the manager and admin roles (checked on the server).
// getToken: returns the logged-in user's access token.
// onAction(action): optional; pass your own router instead of the default (see actionRoutes.js).
// onNavigateTab(tab, params): optional; for dashboards that use tabs.
export default function ManagerChat({ getToken, onAction, onNavigateTab }) {
  return (
    <ChatWidget
      kind="manager"
      title="Stock & Supplier Assistant"
      subtitle="Stock, restocking and suppliers"
      getToken={getToken}
      onAction={onAction || ((a) => openAction(a, { navigateTab: onNavigateTab }))}
      greeting="Hi! Ask me about stock levels, low-stock items, restock requests or suppliers."
      suggestions={["What's running low?", 'Which restock requests are pending?', 'List my suppliers', 'How is FreshFarm performing?']}
    />
  );
}
