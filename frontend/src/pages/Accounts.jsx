import React from 'react';
import { OcrPage } from '../modules/ocr/pages/OcrPage';

// Accounts & Invoices.
// One screen, no tabs: the OCR module's own "Invoices" list (bills with their payment status),
// plus Scan -> Review -> Match & save, all inside frontend/src/modules/ocr.
// The old demo cards and table are removed. The `invoices` prop is still accepted so the parent
// component that renders <Accounts invoices={...} /> does not need to change.
// eslint-disable-next-line no-unused-vars
export function Accounts({ invoices }) {
  return <OcrPage />;
}