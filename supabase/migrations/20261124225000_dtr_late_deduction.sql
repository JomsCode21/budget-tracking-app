alter table public.dtr_settings
  add column if not exists late_deduction_per_minute numeric(12, 2) not null default 0
    check (late_deduction_per_minute >= 0);
