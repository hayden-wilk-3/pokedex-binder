-- =====================================================================
-- Collector's Binder: shareable binder links
-- Run once in Supabase → SQL Editor → New query → Run. Safe to re-run.
-- =====================================================================

alter table public.profiles add column if not exists share_enabled boolean not null default false;
alter table public.profiles add column if not exists share_slug text;
alter table public.profiles add column if not exists share_show_values boolean not null default true;
alter table public.profiles add column if not exists display_name text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_share_slug_key') then
    alter table public.profiles add constraint profiles_share_slug_key unique (share_slug);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_share_slug_format') then
    alter table public.profiles add constraint profiles_share_slug_format
      check (share_slug is null or share_slug ~ '^[A-Za-z0-9]{8,32}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_display_name_length') then
    alter table public.profiles add constraint profiles_display_name_length
      check (display_name is null or char_length(display_name) <= 40);
  end if;
end $$;

-- Sharing is changed only through the server (/api/share), which creates unguessable links.
-- Signed-in users still may update only their currency directly.
revoke update on public.profiles from authenticated;
grant update (currency) on public.profiles to authenticated;

-- Public binders are read only through the server (/api/binder), never directly by anonymous visitors,
-- so no new RLS policies are needed: cards stay private to their owner at the database level.
