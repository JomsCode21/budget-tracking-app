alter table public.goals
  add column if not exists archived_at timestamptz;
