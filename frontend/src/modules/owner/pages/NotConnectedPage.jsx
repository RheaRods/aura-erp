import React from 'react';
import { Page, PageHead } from '../components/ui';
import { Unavailable } from '../components/states';

// Pages whose data the ERP API does not serve yet (live mode). Their old behaviour (local-only edits) lives in demo mode.
const COPY = {
  users: {
    title: 'Manage Users', sub: 'Add, edit and activate or deactivate accounts.',
    card: ['User accounts are not connected', 'Accounts live in the ERP users table and need login (Sanctum) and role checks on the server before they can be managed from here. Until then nothing is listed, so no account can look added or deactivated when it is not.', ['GET /api/me', 'GET /api/owner/users', 'POST|PATCH /api/owner/users']],
  },
  settings: {
    title: 'Shop Settings', sub: 'Admin-only configuration.',
    card: ['Shop settings are not connected', 'There is no store-profile table or endpoint yet, so a Save button here could not really save. It will return when the settings can be read and written through the API.', ['GET /api/owner/settings/shop', 'PUT /api/owner/settings/shop']],
  },
};

export default function NotConnectedPage({ page }) {
  const c = COPY[page];
  return (
    <Page>
      <PageHead title={c.title} sub={c.sub} />
      <Unavailable title={c.card[0]} why={c.card[1]} needs={c.card[2]} />
    </Page>
  );
}
