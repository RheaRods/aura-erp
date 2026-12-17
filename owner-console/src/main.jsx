import React from 'react';
import ReactDOM from 'react-dom/client';
import AdminApp from './admin/AdminApp.jsx';
import './index.css';

// TODAY (no login yet): the console runs as the demo owner.
// LOGIN INTEGRATION: replace <AdminApp role="admin" /> with your auth wrapper, e.g.
//   <AuthGate>{({ user, role, getToken, signOut }) => <AdminApp user={user} role={role} getToken={getToken} onSignOut={signOut} />}</AuthGate>
// See ../LOGIN_INTEGRATION.md.
// Local preview of other roles (development server only, ignored in production builds): http://localhost:5173/?role=manager
const devRole = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('role') : null;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AdminApp role={devRole || 'admin'} />
  </React.StrictMode>,
);
