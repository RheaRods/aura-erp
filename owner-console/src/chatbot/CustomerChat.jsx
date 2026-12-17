import React from 'react';
import ChatWidget from './ChatWidget';
import { openAction } from './actionRoutes';

// Drop into the B2C web app. getToken returns the customer's Supabase access token (or null if logged out).
// onAction(action) is optional: pass your own router (e.g. React Router navigate) instead of the default URL redirect.
export default function CustomerChat({ getToken, onAction }) {
  return (
    <ChatWidget
      kind="customer"
      title="Chat with us"
      subtitle="Products, orders & store info"
      getToken={getToken}
      onAction={onAction || ((a) => openAction(a))}
      greeting="Hi! I can help you find products, track your order, or answer questions about the store."
      suggestions={['Do you have basmati rice?', 'Where is my order?', 'What are your delivery details?']}
    />
  );
}
