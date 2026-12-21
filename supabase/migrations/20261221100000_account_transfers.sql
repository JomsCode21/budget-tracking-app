alter table public.transactions
  add column if not exists transfer_id text;

create or replace function public.create_account_transfer(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_occurred_on date,
  p_note text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  from_currency text;
  to_currency text;
  current_transfer_id text := pg_catalog.gen_random_uuid()::text;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to transfer money.';
  end if;
  if p_from_account_id = p_to_account_id then
    raise exception 'Choose two different accounts.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero.';
  end if;
  if p_occurred_on is null then
    raise exception 'Transfer date is required.';
  end if;

  select currency
  into from_currency
  from public.accounts
  where id = p_from_account_id
    and user_id = current_user_id
    and deleted_at is null;
  if not found then
    raise exception 'The source account is unavailable.';
  end if;

  select currency
  into to_currency
  from public.accounts
  where id = p_to_account_id
    and user_id = current_user_id
    and deleted_at is null;
  if not found then
    raise exception 'The destination account is unavailable.';
  end if;
  if from_currency <> to_currency then
    raise exception 'Transfers between different currencies are not supported.';
  end if;

  insert into public.transactions (
    user_id, account_id, category_id, kind, amount, note, occurred_on, transfer_id
  )
  values
    (current_user_id, p_from_account_id, null, 'expense', p_amount, p_note, p_occurred_on, current_transfer_id),
    (current_user_id, p_to_account_id, null, 'income', p_amount, p_note, p_occurred_on, current_transfer_id);
end;
$$;

revoke all on function public.create_account_transfer(uuid, uuid, numeric, date, text) from public;
revoke all on function public.create_account_transfer(uuid, uuid, numeric, date, text) from anon;
grant execute on function public.create_account_transfer(uuid, uuid, numeric, date, text) to authenticated;
