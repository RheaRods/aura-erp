# agents/procurement

Procurement LLM agents (CrewAI). Reasoning and language only; no calculations, thresholds or DB access. Laravel computes the scores and passes them in.

Planned agents (only these three):
1. **Supplier Performance**: reads supplier history and review comments, returns red/green flags with reasons.
2. **Vendor Selection**: combines the code scores with the flags and returns the top 3 with a rationale.
3. **Email**: drafts PO emails and classifies distributor replies (confirm / decline / counter-price / partial qty / question).
