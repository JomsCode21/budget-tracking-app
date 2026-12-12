alter table public.dtr_entries
  add column if not exists incentive_amount numeric(12, 2) not null default 0
    check (incentive_amount >= 0);
