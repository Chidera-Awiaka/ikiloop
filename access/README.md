# Ikiloop Access

Accessibility fixes for online stores (Shopify first), sold worldwide. Page at `/access/`, free scanner at `/api/scan?url=`.

- `index.html` — offer page: free scan, why-now facts (cited), Fix Sprint $490 / care $49, FAQ, booking form → Supabase `ax_leads`
- `../api/scan.js` — Vercel function, no dependencies: fetches one public page (blocks private IPs, 3 redirects, 9s, 2 MB) and runs 14 static WCAG checks
- `supabase.sql` — run once to create `ax_leads`
- Checkout: paste Stripe Payment Links into `PAY` in index.html. Empty = invoice after scope is confirmed.
- Honesty rules: never claim "100% compliant" or "lawsuit-proof"; no legal advice; scans are partial.
