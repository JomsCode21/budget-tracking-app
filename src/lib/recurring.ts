import { supabase } from './supabase';
import { nextOccurrence, todayLocal } from './dates';
import { scheduleReminders } from './reminders';
import { RecurringRule } from '../types';

// Creates every transaction that has come due, then moves next_due forward.
export async function processDueRules(): Promise<RecurringRule[]> {
  const today = todayLocal();
  const { data, error } = await supabase
    .from('recurring_rules')
    .select('*')
    .eq('active', true)
    .is('deleted_at', null)
    .lte('next_due', today);
  if (error) throw new Error(`Could not load recurring items: ${error.message}`);
  if (!data) throw new Error('Could not load recurring items.');

  const dueTodayRules: RecurringRule[] = [];
  for (const r of data as RecurringRule[]) {
    const rows = [];
    let due = r.next_due;
    let guard = 0;
    let includesToday = false;
    const remainingPayments = r.payment_limit === null
      ? Infinity
      : Math.max(0, r.payment_limit - r.payments_made);
    while (due <= today && guard < 366 && rows.length < remainingPayments) {
      rows.push({
        account_id: r.account_id,
        category_id: r.category_id,
        kind: r.kind,
        amount: r.amount,
        note: r.name,
        occurred_on: due,
        recurring_rule_id: r.id,
      });
      if (due === today) includesToday = true;
      due = nextOccurrence(due, r.frequency, r.anchor_day);
      guard++;
    }
    if (rows.length === 0) continue;

    const ins = await supabase
      .from('transactions')
      .upsert(rows, { onConflict: 'recurring_rule_id,occurred_on', ignoreDuplicates: true });
    if (ins.error) throw new Error(`Could not create transactions for "${r.name}": ${ins.error.message}`);

    const updated = await supabase
      .from('recurring_rules')
      .update({
        next_due: due,
        payments_made: r.payments_made + rows.length,
        active: rows.length < remainingPayments,
        archived_at: rows.length >= remainingPayments
          ? new Date().toISOString()
          : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', r.id);
    if (updated.error) {
      throw new Error(`Transactions were created, but "${r.name}" could not be rescheduled: ${updated.error.message}`);
    }
    if (includesToday) dueTodayRules.push(r);
  }
  return dueTodayRules;
}

export async function syncRecurring(): Promise<boolean> {
  const dueTodayRules = await processDueRules();
  const { data, error } = await supabase
    .from('recurring_rules')
    .select('*')
    .eq('active', true)
    .is('deleted_at', null);
  if (error) throw new Error(`Could not load recurring items for reminders: ${error.message}`);
  return scheduleReminders((data ?? []) as RecurringRule[], dueTodayRules);
}

export async function markRecurringPaidEarly(ruleId: string, paidOn: string): Promise<void> {
  const { error } = await supabase.rpc('mark_recurring_paid_early', {
    p_rule_id: ruleId,
    p_paid_on: paidOn,
  });
  if (error) throw new Error(`Could not record early payment: ${error.message}`);
}

export async function markRecurringPaidInFull(
  ruleId: string,
  paidOn: string,
  amount: number,
): Promise<void> {
  const { error } = await supabase.rpc('mark_recurring_paid_in_full', {
    p_rule_id: ruleId,
    p_paid_on: paidOn,
    p_payoff_amount: amount,
  });
  if (error) throw new Error(`Could not record full payoff: ${error.message}`);
}