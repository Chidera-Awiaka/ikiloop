-- Braid Book leads (intake form). Same Supabase project as the Ikiloop site.
-- Anyone can submit; only the dashboard (service role) can read.
create table if not exists bb_leads (
  id bigint generated always as identity primary key,
  plan text not null check (plan in ('founding','setup','care','question')),
  business text not null check (char_length(business) between 1 and 80),
  contact text not null check (char_length(contact) between 1 and 120),
  city text check (char_length(city) <= 40),
  current text check (char_length(current) <= 60),
  note text check (char_length(note) <= 280),
  stage text not null default 'new' check (stage in ('new','contacted','demo','paid','delivered','review','lost')),
  at timestamptz not null default now()
);
alter table bb_leads enable row level security;
drop policy if exists "bb leads add" on bb_leads;
create policy "bb leads add" on bb_leads for insert to anon with check (stage = 'new');
