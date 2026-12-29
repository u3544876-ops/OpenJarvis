-- OpenJarvis cloud skill library
-- Run this in the Supabase SQL Editor.
create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  instructions text not null,
  input_schema jsonb not null default '{}'::jsonb,
  tests jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists skills_user_updated_idx on public.skills(user_id, updated_at desc);
alter table public.skills enable row level security;
drop policy if exists "Users can read their own skills" on public.skills;
create policy "Users can read their own skills" on public.skills for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own skills" on public.skills;
create policy "Users can insert their own skills" on public.skills for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own skills" on public.skills;
create policy "Users can update their own skills" on public.skills for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own skills" on public.skills;
create policy "Users can delete their own skills" on public.skills for delete using (auth.uid() = user_id);
