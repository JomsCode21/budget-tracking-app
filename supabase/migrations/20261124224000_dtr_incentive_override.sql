alter table public.dtr_entries
  add column if not exists incentive_override text
    check (incentive_override in ('none', 'premium_30', 'double'));
