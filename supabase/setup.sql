-- NEXORA STREET OPS | Supabase initial setup
-- Run this entire file once in Supabase Dashboard -> SQL Editor.
-- Realtime private channels are scoped to authenticated users and the Nexora topic prefix.

create table if not exists public.players (
    id uuid primary key references auth.users(id) on delete cascade,
    username text not null,
    avatar_url text,
    created_at timestamptz not null default now()
);

create unique index if not exists players_username_lower_unique
    on public.players (lower(username));

alter table public.players enable row level security;
grant select, insert, update on public.players to authenticated;

drop policy if exists "Nexora profiles visible to signed-in players" on public.players;
create policy "Nexora profiles visible to signed-in players"
    on public.players for select to authenticated
    using (true);

drop policy if exists "Nexora players create own profile" on public.players;
create policy "Nexora players create own profile"
    on public.players for insert to authenticated
    with check ((select auth.uid()) = id);

drop policy if exists "Nexora players update own profile" on public.players;
create policy "Nexora players update own profile"
    on public.players for update to authenticated
    using ((select auth.uid()) = id)
    with check ((select auth.uid()) = id);

-- Public read is needed so a profile picture can render without exposing account secrets.
-- Writes are restricted to the authenticated user's own UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/webp'])
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Nexora avatar images are publicly readable" on storage.objects;
create policy "Nexora avatar images are publicly readable"
    on storage.objects for select to anon, authenticated
    using (bucket_id = 'avatars');

drop policy if exists "Nexora players upload own avatar" on storage.objects;
create policy "Nexora players upload own avatar"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

drop policy if exists "Nexora players update own avatar" on storage.objects;
create policy "Nexora players update own avatar"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    )
    with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

-- Realtime uses private channels. Do not add ALTER TABLE to realtime.messages;
-- Supabase already manages RLS on that protected table.
drop policy if exists "Nexora signed-in players receive arena events" on realtime.messages;
create policy "Nexora signed-in players receive arena events"
    on realtime.messages for select to authenticated
    using (
        (select realtime.topic()) like 'nexora-street-ops:%'
        and extension in ('broadcast', 'presence')
    );

drop policy if exists "Nexora signed-in players send arena events" on realtime.messages;
create policy "Nexora signed-in players send arena events"
    on realtime.messages for insert to authenticated
    with check (
        (select realtime.topic()) like 'nexora-street-ops:%'
        and extension in ('broadcast', 'presence')
    );
