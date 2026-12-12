-- =====================================================================
-- Collector's Binder: database schema, Row-Level Security and storage
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- It is safe to re-run: every statement is idempotent.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Profiles: one row per user. Billing fields are written ONLY by the
-- server (service role) from the Stripe webhook; users can change only
-- their display currency.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  email                  text,
  currency               text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  is_pro                 boolean not null default false,
  lifetime               boolean not null default false,
  pro_plan               text check (pro_plan in ('monthly', 'lifetime')),
  stripe_customer_id     text unique,
  stripe_subscription_id text,
  subscription_status    text,
  current_period_end     timestamptz,
  share_enabled          boolean not null default false,
  share_slug             text unique check (share_slug is null or share_slug ~ '^[A-Za-z0-9]{8,32}$'),
  share_show_values      boolean not null default true,
  display_name           text check (display_name is null or char_length(display_name) <= 40),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Column-level lock-down: signed-in users may update ONLY the currency column.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (currency) on public.profiles to authenticated;

-- Create a profile automatically when someone signs up (email or Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the profile email in step if the user changes it.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email, updated_at = now() where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- Cards: each user's binder. RLS limits every operation to the owner.
-- ---------------------------------------------------------------------
create table if not exists public.cards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_no    integer not null,
  name        text not null check (char_length(name) between 1 and 120),
  pokemon     text not null default '' check (char_length(pokemon) <= 120),
  type        text not null default 'Colorless' check (type in
                ('Grass','Fire','Water','Lightning','Psychic','Fighting','Darkness','Metal','Dragon','Fairy','Colorless')),
  set_name    text not null default '' check (char_length(set_name) <= 160),
  number      text not null default '' check (char_length(number) <= 40),
  rarity      text not null default '' check (char_length(rarity) <= 80),
  variant     text not null default '' check (char_length(variant) <= 120),
  language    text not null default 'English' check (char_length(language) <= 40),
  condition   text not null default 'Near Mint' check (char_length(condition) <= 60),
  qty         integer not null default 1 check (qty between 0 and 9999),
  value       numeric(12, 2) not null default 0 check (value >= 0),
  psa8        numeric(12, 2) check (psa8 >= 0),
  psa9        numeric(12, 2) check (psa9 >= 0),
  psa10       numeric(12, 2) check (psa10 >= 0),
  psa_note    text not null default '' check (char_length(psa_note) <= 2000),
  priced      date,
  source      text not null default '' check (char_length(source) <= 300),
  note        text not null default '' check (char_length(note) <= 2000),
  page        integer check (page >= 1),
  slot        integer check (slot between 1 and 9),
  image_path  text check (image_path is null or char_length(image_path) <= 2100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, entry_no)
);

create index if not exists cards_user_idx on public.cards (user_id, page, slot);

alter table public.cards enable row level security;

drop policy if exists "cards: read own" on public.cards;
create policy "cards: read own" on public.cards
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "cards: insert own" on public.cards;
create policy "cards: insert own" on public.cards
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "cards: update own" on public.cards;
create policy "cards: update own" on public.cards
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "cards: delete own" on public.cards;
create policy "cards: delete own" on public.cards
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.cards from anon;
grant select, insert, update, delete on public.cards to authenticated;

-- Free plan limit, entry numbers and pocket placement are enforced in the
-- database so they cannot be bypassed from the browser.
create or replace function public.cards_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  free_limit constant integer := 15;
  pro boolean;
  n integer;
  used integer[];
  i integer := 0;
begin
  if new.user_id is null then
    new.user_id := auth.uid();
  end if;
  if new.user_id is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;

  -- Serialise inserts per user so the limit and numbering are race-free.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

  select coalesce(p.is_pro, false) into pro from public.profiles p where p.id = new.user_id;
  select count(*) into n from public.cards c where c.user_id = new.user_id;

  if not coalesce(pro, false) and n >= free_limit then
    raise exception 'FREE_LIMIT: the free plan holds % cards', free_limit using errcode = 'P0001';
  end if;

  select coalesce(max(c.entry_no), 0) + 1 into new.entry_no from public.cards c where c.user_id = new.user_id;

  if new.page is null or new.slot is null or exists (
    select 1 from public.cards c where c.user_id = new.user_id and c.page = new.page and c.slot = new.slot
  ) then
    select coalesce(array_agg((c.page - 1) * 9 + (c.slot - 1)), '{}') into used
    from public.cards c where c.user_id = new.user_id and c.page is not null and c.slot is not null;
    while i = any (used) loop
      i := i + 1;
    end loop;
    new.page := i / 9 + 1;
    new.slot := i % 9 + 1;
  end if;

  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists cards_before_insert on public.cards;
create trigger cards_before_insert
  before insert on public.cards
  for each row execute function public.cards_before_insert();

create or replace function public.cards_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.user_id := old.user_id;     -- cards can never change owner
  new.entry_no := old.entry_no;   -- entry numbers are permanent
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists cards_before_update on public.cards;
create trigger cards_before_update
  before update on public.cards
  for each row execute function public.cards_before_update();

-- ---------------------------------------------------------------------
-- Price history: written by the server when Pro users refresh prices.
-- ---------------------------------------------------------------------
create table if not exists public.price_history (
  id          bigint generated always as identity primary key,
  card_id     uuid not null references public.cards (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  value       numeric(12, 2) not null,
  currency    text not null default 'USD',
  source      text not null default '',
  recorded_at timestamptz not null default now()
);

create index if not exists price_history_card_idx on public.price_history (card_id, recorded_at desc);

alter table public.price_history enable row level security;

drop policy if exists "price_history: read own" on public.price_history;
create policy "price_history: read own" on public.price_history
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.price_history from anon, authenticated;
grant select on public.price_history to authenticated;

-- ---------------------------------------------------------------------
-- Stripe events already processed (webhook idempotency). Server only.
-- ---------------------------------------------------------------------
create table if not exists public.stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;

-- ---------------------------------------------------------------------
-- Card photos: private bucket, one folder per user (<user id>/...).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-photos', 'card-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "card photos: read own" on storage.objects;
create policy "card photos: read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card photos: upload own" on storage.objects;
create policy "card photos: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card photos: update own" on storage.objects;
create policy "card photos: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "card photos: delete own" on storage.objects;
create policy "card photos: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
