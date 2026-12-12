# Braid Book (agency offer page)

Done-for-you booking + deposit pages for braiders in Waterloo Region / GTA. Lives at `/braids/`.

- `index.html` — offer page: no-show calculator, demo, pricing, FAQ, intake form → Supabase `bb_leads`
- `demo/` — the booking page clients get (prototype, localStorage only)
- `supabase.sql` — run once to create `bb_leads` (insert-only for the public)
- Checkout: paste Stripe Payment Link URLs into `PAY` at the top of the script. Empty = "pay by e-Transfer after preview".
