create extension if not exists "pgcrypto";

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 48),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{5}$'),
  name text not null check (char_length(name) between 1 and 64),
  host_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create type public.room_role as enum ('host', 'member');

create table public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 48),
  role public.room_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  prompt text not null check (char_length(prompt) between 1 and 120),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  duration_seconds integer not null default 120 check (duration_seconds > 0),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint challenge_ends_after_start check (ends_at > starts_at)
);

create index challenges_room_ends_idx on public.challenges (room_id, ends_at desc);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 48),
  storage_path text not null,
  caption text not null default '' check (char_length(caption) <= 160),
  submitted_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);

create index room_members_user_id_idx on public.room_members (user_id);
create index challenges_room_starts_idx on public.challenges (room_id, starts_at desc);
create index submissions_challenge_idx on public.submissions (challenge_id, submitted_at asc);
create index submissions_room_idx on public.submissions (room_id, submitted_at desc);

alter publication supabase_realtime add table public.room_members;
alter publication supabase_realtime add table public.challenges;
alter publication supabase_realtime add table public.submissions;

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.challenges enable row level security;
alter table public.submissions enable row level security;

create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = target_room_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_room_host(target_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = target_room_id
      and user_id = auth.uid()
      and role = 'host'
  );
$$;

create policy "Users can read their profile"
  on public.profiles for select
  using (id = auth.uid());

create policy "Users can upsert their profile"
  on public.profiles for insert
  with check (id = auth.uid());

create policy "Users can update their profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Members can read their rooms"
  on public.rooms for select
  using (public.is_room_member(id));

create policy "Authenticated users can create rooms they host"
  on public.rooms for insert
  with check (host_id = auth.uid());

create policy "Members can read room roster"
  on public.room_members for select
  using (public.is_room_member(room_id));

create policy "Authenticated users can join rooms"
  on public.room_members for insert
  with check (user_id = auth.uid() and role = 'member');

create policy "Members can read room challenges"
  on public.challenges for select
  using (public.is_room_member(room_id));

create policy "Hosts can start challenges"
  on public.challenges for insert
  with check (created_by = auth.uid() and public.is_room_host(room_id));

create policy "Members can read unlocked submissions"
  on public.submissions for select
  using (
    public.is_room_member(room_id)
    and (
      exists (
        select 1
        from public.challenges c
        where c.id = challenge_id
          and c.ends_at <= now()
      )
      or exists (
        select 1
        from public.submissions mine
        where mine.challenge_id = submissions.challenge_id
          and mine.user_id = auth.uid()
      )
    )
  );

create policy "Members can create their own submissions"
  on public.submissions for insert
  with check (
    user_id = auth.uid()
    and public.is_room_member(room_id)
    and exists (
      select 1
      from public.challenges c
      where c.id = challenge_id
        and c.room_id = submissions.room_id
        and c.ends_at > now()
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fan-cam-submissions',
  'fan-cam-submissions',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Members can read room submission photos"
  on storage.objects for select
  using (
    bucket_id = 'fan-cam-submissions'
    and exists (
      select 1
      from public.submissions s
      join public.challenges c on c.id = s.challenge_id
      join public.room_members rm on rm.room_id = s.room_id
      where s.storage_path = storage.objects.name
        and rm.user_id = auth.uid()
        and (
          c.ends_at <= now()
          or exists (
            select 1
            from public.submissions mine
            where mine.challenge_id = s.challenge_id
              and mine.user_id = auth.uid()
          )
        )
    )
  );
