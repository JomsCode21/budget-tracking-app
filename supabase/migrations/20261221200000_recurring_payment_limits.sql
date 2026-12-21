alter table public.recurring_rules
  add column if not exists payment_limit integer,
  add column if not exists payments_made integer not null default 0,
  add column if not exists archived_at timestamptz;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'recurring_rules_payment_limit_check'
       and conrelid = 'public.recurring_rules'::regclass
  ) then
    alter table public.recurring_rules
      add constraint recurring_rules_payment_limit_check
        check (
          payment_limit is null or
          (payment_limit > 0 and kind = 'expense' and frequency = 'monthly')
        );
  end if;

  if not exists (
    select 1
      from pg_constraint
     where conname = 'recurring_rules_payments_made_check'
       and conrelid = 'public.recurring_rules'::regclass
  ) then
    alter table public.recurring_rules
      add constraint recurring_rules_payments_made_check
        check (
          payments_made >= 0 and
          (payment_limit is null or payments_made <= payment_limit)
        );
  end if;
end;
$$;

create or replace function public.mark_recurring_paid_early(
  p_rule_id uuid,
  p_paid_on date
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_rule public.recurring_rules%rowtype;
  v_next_month date;
  v_days_in_next_month integer;
  v_following_due date;
  v_completed boolean;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to record a payment.';
  end if;

  select *
    into v_rule
    from public.recurring_rules
   where id = p_rule_id
     and user_id = auth.uid()
   for update;

  if not found or v_rule.deleted_at is not null then
    raise exception 'This recurring item is unavailable.';
  end if;
  if not v_rule.active or v_rule.archived_at is not null then
    raise exception 'This recurring item is not active.';
  end if;
  if v_rule.kind <> 'expense' or v_rule.frequency <> 'monthly' then
    raise exception 'Only active monthly expenses can be marked paid early.';
  end if;
  if p_paid_on is null or p_paid_on >= v_rule.next_due then
    raise exception 'This payment is not before the next due date.';
  end if;
  if v_rule.payment_limit is not null and v_rule.payments_made >= v_rule.payment_limit then
    raise exception 'This payment plan is already complete.';
  end if;
  if exists (
    select 1
      from public.transactions
     where user_id = auth.uid()
       and recurring_rule_id = v_rule.id
       and occurred_on = p_paid_on
  ) then
    raise exception 'A transaction for this recurring item is already recorded on that date.';
  end if;

  v_next_month := (date_trunc('month', v_rule.next_due)::date + interval '1 month')::date;
  v_days_in_next_month := extract(
    day from (v_next_month + interval '1 month' - interval '1 day')
  )::integer;
  v_following_due := v_next_month + least(v_rule.anchor_day, v_days_in_next_month) - 1;
  v_completed := v_rule.payment_limit is not null
    and v_rule.payments_made + 1 >= v_rule.payment_limit;

  insert into public.transactions (
    user_id,
    account_id,
    category_id,
    kind,
    amount,
    note,
    occurred_on,
    recurring_rule_id
  ) values (
    auth.uid(),
    v_rule.account_id,
    v_rule.category_id,
    v_rule.kind,
    v_rule.amount,
    v_rule.name,
    p_paid_on,
    v_rule.id
  );

  update public.recurring_rules
     set next_due = v_following_due,
         payments_made = payments_made + 1,
         active = not v_completed,
         archived_at = case when v_completed then v_now else null end,
         updated_at = v_now
   where id = v_rule.id;
end;
$$;

revoke all on function public.mark_recurring_paid_early(uuid, date) from public;
grant execute on function public.mark_recurring_paid_early(uuid, date) to authenticated;

create or replace function public.mark_recurring_paid_in_full(
  p_rule_id uuid,
  p_paid_on date,
  p_payoff_amount numeric
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_rule public.recurring_rules%rowtype;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to record a payment.';
  end if;

  select *
    into v_rule
    from public.recurring_rules
   where id = p_rule_id
     and user_id = auth.uid()
   for update;

  if not found or v_rule.deleted_at is not null then
    raise exception 'This recurring item is unavailable.';
  end if;
  if not v_rule.active or v_rule.archived_at is not null then
    raise exception 'This recurring item is not active.';
  end if;
  if v_rule.kind <> 'expense' or v_rule.frequency <> 'monthly' or v_rule.payment_limit is null then
    raise exception 'Only limited monthly expenses can be paid off in full.';
  end if;
  if p_paid_on is null or p_paid_on >= v_rule.next_due then
    raise exception 'This payment is not before the next due date.';
  end if;
  if v_rule.payments_made >= v_rule.payment_limit then
    raise exception 'This payment plan is already complete.';
  end if;
  if p_payoff_amount is null
     or p_payoff_amount <= 0
     or p_payoff_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'The payoff amount must be greater than zero.';
  end if;
  if exists (
    select 1
      from public.transactions
     where user_id = auth.uid()
       and recurring_rule_id = v_rule.id
       and occurred_on = p_paid_on
  ) then
    raise exception 'A transaction for this recurring item is already recorded on that date.';
  end if;

  insert into public.transactions (
    user_id,
    account_id,
    category_id,
    kind,
    amount,
    note,
    occurred_on,
    recurring_rule_id
  ) values (
    auth.uid(),
    v_rule.account_id,
    v_rule.category_id,
    v_rule.kind,
    p_payoff_amount,
    v_rule.name,
    p_paid_on,
    v_rule.id
  );

  update public.recurring_rules
     set payments_made = payment_limit,
         active = false,
         archived_at = v_now,
         updated_at = v_now
   where id = v_rule.id;
end;
$$;

revoke all on function public.mark_recurring_paid_in_full(uuid, date, numeric) from public;
grant execute on function public.mark_recurring_paid_in_full(uuid, date, numeric) to authenticated;

create or replace function public.delete_recurring_rule(p_rule_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to delete a recurring item.';
  end if;

  perform 1
    from public.recurring_rules
   where id = p_rule_id
     and user_id = auth.uid()
   for update;

  if not found then
    raise exception 'This recurring item is unavailable.';
  end if;

  delete from public.transactions
   where user_id = auth.uid()
     and recurring_rule_id = p_rule_id;

  delete from public.recurring_rules
   where id = p_rule_id
     and user_id = auth.uid();
end;
$$;

revoke all on function public.delete_recurring_rule(uuid) from public;
grant execute on function public.delete_recurring_rule(uuid) to authenticated;
