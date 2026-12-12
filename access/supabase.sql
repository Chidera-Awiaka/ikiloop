-- Ikiloop Access leads (Fix Sprint / care plan bookings). Anyone can submit; only the dashboard reads.
create table if not exists ax_leads (
  id bigint generated always as identity primary key,
  plan text not null check (plan in ('sprint','care')),
  store text not null check (char_length(store) between 3 and 200),
  email text not null check (char_length(email) between 5 and 120 and email like '%@%'),
  platform text check (char_length(platform) <= 30),
  reason text check (char_length(reason) <= 60),
  note text check (char_length(note) <= 280),
  scan_issues int check (scan_issues between 0 and 50),
  stage text not null default 'new' check (stage in ('new','contacted','scoped','paid','fixing','delivered','care','lost')),
  at timestamptz not null default now()
);
alter table ax_leads enable row level security;
drop policy if exists "ax leads add" on ax_leads;
create policy "ax leads add" on ax_leads for insert to anon with check (stage = 'new');
grant insert on ax_leads to anon;
