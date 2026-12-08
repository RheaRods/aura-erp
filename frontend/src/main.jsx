import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/urbanist'
import './index.css';
import { CurrentUserProvider } from './lib/auth/CurrentUserContext';
import RequireAuth from './lib/auth/RequireAuth';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CurrentUserProvider>
      <RequireAuth>
        <App />
      </RequireAuth>
    </CurrentUserProvider>
  </React.StrictMode>,
);