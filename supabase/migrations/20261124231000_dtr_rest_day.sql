alter table public.dtr_settings
  add column if not exists rest_day smallint not null default 0
    check (rest_day between 0 and 6);
