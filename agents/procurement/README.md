# agents/procurement

| Endpoint | Agent | Answer |
|---|---|---|
| `POST /procurement/supplier-performance` | Supplier Performance Analyst | per supplier: flag, reasons, patterns, data gaps |
| `POST /procurement/vendor-selection` | Vendor Selection Advisor | top 3 with rationale, who was left out, why it differs from the code ranking |
| `POST /procurement/email/draft-po` | Email Assistant | subject + body |
| `POST /procurement/email/classify-reply` | Email Assistant | intent, counter price / quantity, date, confidence, summary, `needs_review` |

Code has the last word (`service.py`):
- The agents have no field for a score or ranking confidence, and can only pick suppliers they were given.
- The PO email's items, prices, total, date and address are written by code; the agent writes only the sentences around them.
- Supplier replies are untrusted. Text that tries to instruct the software is always `unclear` + `needs_review`, whatever the model answered. A price or quantity that isn't in the message is removed. Confidence below 0.7 needs a manager.
