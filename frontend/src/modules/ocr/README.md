# frontend/src/modules/ocr

Invoice OCR screens (Britnie's module). Same layout as `modules/procurement`.

| Folder / file | What it is |
|---|---|
| `pages/OcrPage.jsx` | The module's container: state, the 3 steps (scan, review, match & save) and the Saved invoices tab. Exports `OcrPage` |
| `pages/ScanPage.jsx` `ReviewPage.jsx` `MatchPage.jsx` `HistoryPage.jsx` | Step 1 (with the duplicate error), step 2 (only what the bill says), step 3 (3-way match, save), Saved invoices |
| `components/` | `Stepper`, `MatchBadge`, `PoSummary` (result, ₹ excess, still to come, damaged balance), `DuplicateWarning` |
| `hooks/useInvoiceHistory.js` | Load, edit, save, re-check, reject / reopen, delete, export |
| `api/ocrApi.js` | One small function per call to `/api/ocr/*`, made through the shared `src/lib/api.js` (never calls anything else) |
| `utils/` | `match.js` (live preview of the 3-way match; Laravel runs the real one on save: `ThreeWayMatcher.php`, keep both the same), `ocr.js` (Tesseract reads the image in the browser), `labels.js` (words shown on screen) |
| `ocr.css` | Styles. Every rule starts with `.ocr-root`, so they cannot change other pages |

Show it on **Accounts -> Invoices**: `import { OcrPage } from '../modules/ocr/pages/OcrPage';` then `<OcrPage />`.
Needs `tesseract.js` and `lucide-react` in `frontend/package.json`.
