import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
} from 'react-native';
import { SafeAreaView, Text, TextInput, View } from '../components/ThemedNative';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { ensureDefaultCategories } from '../lib/categories';
import { nextOccurrence, todayLocal } from '../lib/dates';
import { markRecurringPaidEarly, markRecurringPaidInFull, syncRecurring } from '../lib/recurring';
import { CurrencyInfo, convertToCurrency, formatMoney, getCurrencySymbol, loadCurrency } from '../lib/currency';
import { Account, Category, Kind, RecurringRule } from '../types';
import AnimatedPressable from '../components/AnimatedPressable';
import { CurrencySelector, useDisplayCurrency } from '../components/DisplayCurrency';

type ChoiceChipProps = {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
};

function ChoiceChip({ label, active, onPress, icon }: ChoiceChipProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.choiceChip, active && s.choiceChipActive, pressed && s.pressed]}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
    >
      {icon ? <Ionicons name={icon} size={16} color={active ? '#FFFFFF' : '#697187'} /> : null}
      <Text style={active ? s.choiceTextActive : s.choiceText}>{label}</Text>
      {active ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
    </Pressable>
  );
}

function isValidDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  return parsed.getFullYear() === Number(year)
    && parsed.getMonth() === Number(month) - 1
    && parsed.getDate() === Number(day);
}

function formatLocalDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromInput(value: string) {
  if (!isValidDate(value)) return new Date();
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDueDate(value: string) {
  if (!isValidDate(value)) return value;
  const date = dateFromInput(value);
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export default function RecurringScreen() {
  const { currency: displayCurrency } = useDisplayCurrency();
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [todayPaymentRuleIds, setTodayPaymentRuleIds] = useState<Set<string>>(new Set());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cur, setCur] = useState<CurrencyInfo>({ base: 'PHP', rates: {} });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [paymentChoiceRule, setPaymentChoiceRule] = useState<RecurringRule | null>(null);
  const [payoffRule, setPayoffRule] = useState<RecurringRule | null>(null);
  const [payoffAmount, setPayoffAmount] = useState('');

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<Kind>('expense');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('monthly');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [start, setStart] = useState(todayLocal());
  const [monthsToPay, setMonthsToPay] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await ensureDefaultCategories();
      const today = todayLocal();
      const [r, a, c, t, currency] = await Promise.all([
        supabase
          .from('recurring_rules')
          .select('*, categories(name), accounts(name, currency)')
          .is('deleted_at', null)
          .order('next_due'),
        supabase.from('accounts').select('*').is('deleted_at', null).order('created_at'),
        supabase.from('categories').select('*').is('deleted_at', null).order('name'),
        supabase
          .from('transactions')
          .select('recurring_rule_id')
          .eq('occurred_on', today)
          .not('recurring_rule_id', 'is', null),
        loadCurrency(),
      ]);
      const err = r.error || a.error || c.error || t.error;
      if (err) {
        setLoadError(err.message);
        return;
      }
      setLoadError(null);
      setRules(r.data as unknown as RecurringRule[]);
      setTodayPaymentRuleIds(new Set(
        (t.data ?? [])
          .map((transaction) => transaction.recurring_rule_id)
          .filter((ruleId): ruleId is string => typeof ruleId === 'string'),
      ));
      setAccounts(a.data as Account[]);
      setCategories(c.data as Category[]);
      setCur(currency);
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function closeForm() {
    if (saving) return;
    setShow(false);
    setShowDatePicker(false);
  }

  function openNew() {
    if (accounts.length === 0) {
      return Alert.alert('No account yet', 'Add an account first from More → Accounts.');
    }
    setName('');
    setAmount('');
    setKind('expense');
    setFrequency('monthly');
    setCategoryId(null);
    setAccountId(accounts[0].id);
    setStart(todayLocal());
    setMonthsToPay('');
    setShowDatePicker(false);
    setShow(true);
  }

  function onDateValueChange(_event: DateTimePickerChangeEvent, value: Date) {
    setStart(formatLocalDate(value));
    if (Platform.OS !== 'ios') setShowDatePicker(false);
  }

  async function create() {
    const value = Number(amount.trim().replace(',', '.'));
    if (!name.trim()) return Alert.alert('Enter a name', 'Give this recurring item a short label.');
    if (!Number.isFinite(value) || value <= 0) return Alert.alert('Invalid amount', 'Enter an amount greater than 0.');
    if (!accountId) return Alert.alert('Pick an account', 'Choose where this item should be recorded.');
    if (!isValidDate(start)) return Alert.alert('Invalid date', 'Choose a valid first due date.');
    const months = monthsToPay.trim();
    const paymentLimit = kind === 'expense' && frequency === 'monthly' && months
      ? Number(months)
      : null;
    if (
      paymentLimit !== null &&
      (!/^\d+$/.test(months) || !Number.isSafeInteger(paymentLimit) || paymentLimit <= 0)
    ) {
      return Alert.alert('Invalid number of months', 'Enter a whole number greater than 0.');
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('recurring_rules').insert({
        name: name.trim(),
        account_id: accountId,
        category_id: categoryId,
        kind,
        amount: value,
        frequency,
        anchor_day: Number(start.slice(8, 10)),
        next_due: start,
        payment_limit: paymentLimit,
        payments_made: 0,
        archived_at: null,
      });
      if (error) {
        Alert.alert('Save failed', error.message);
        return;
      }

      setShow(false);
      setShowDatePicker(false);
      try {
        const remindersEnabled = await syncRecurring();
        if (!remindersEnabled) {
          Alert.alert(
            'Reminders unavailable',
            'Enable notifications in your device settings, or use the iOS/Android app, to receive recurring reminders.',
          );
        }
      } catch (error: unknown) {
        Alert.alert('Sync failed', error instanceof Error ? error.message : String(error));
      }
      await load();
    } catch (error: unknown) {
      Alert.alert('Save failed', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(rule: RecurringRule, value: boolean) {
    let nextDue = rule.next_due;
    if (value) {
      const today = todayLocal();
      let guard = 0;
      while (nextDue < today && guard < 366) {
        nextDue = nextOccurrence(nextDue, rule.frequency, rule.anchor_day);
        guard++;
      }
    }

    setBusyRuleId(rule.id);
    try {
      const { error } = await supabase
        .from('recurring_rules')
        .update({ active: value, next_due: nextDue, updated_at: new Date().toISOString() })
        .eq('id', rule.id);
      if (error) {
        Alert.alert('Update failed', error.message);
        return;
      }
      try {
        const remindersEnabled = await syncRecurring();
        if (value && !remindersEnabled) {
          Alert.alert(
            'Reminders unavailable',
            'Enable notifications in your device settings, or use the iOS/Android app, to receive recurring reminders.',
          );
        }
      } catch (error: unknown) {
        Alert.alert('Sync failed', error instanceof Error ? error.message : String(error));
      }
      await load();
    } catch (error: unknown) {
      Alert.alert('Update failed', error instanceof Error ? error.message : String(error));
    } finally {
      setBusyRuleId(null);
    }
  }

  async function markPaidEarly(rule: RecurringRule) {
    setBusyRuleId(rule.id);
    try {
      await markRecurringPaidEarly(rule.id, todayLocal());
      setPaymentChoiceRule(null);
      try {
        await syncRecurring();
      } catch (error: unknown) {
        Alert.alert(
          'Payment recorded, but reminders could not sync',
          error instanceof Error ? error.message : String(error),
        );
      }
      await load();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('already recorded on that date')) {
        setTodayPaymentRuleIds((current) => new Set(current).add(rule.id));
        setPaymentChoiceRule(null);
        Alert.alert(
          'Payment already recorded today',
          'Only one payment transaction for this recurring item can be recorded per day.',
        );
      } else {
        Alert.alert('Payment failed', message);
      }
    } finally {
      setBusyRuleId(null);
    }
  }

  function choosePayment(rule: RecurringRule) {
    setPaymentChoiceRule(rule);
  }

  async function payOffInFull() {
    if (!payoffRule) return;
    const value = Number(payoffAmount.trim().replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert('Invalid payoff amount', 'Enter an amount greater than 0.');
      return;
    }

    setBusyRuleId(payoffRule.id);
    try {
      await markRecurringPaidInFull(payoffRule.id, todayLocal(), value);
      setPayoffRule(null);
      try {
        await syncRecurring();
      } catch (error: unknown) {
        Alert.alert(
          'Payment recorded, but reminders could not sync',
          error instanceof Error ? error.message : String(error),
        );
      }
      await load();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('already recorded on that date')) {
        setTodayPaymentRuleIds((current) => new Set(current).add(payoffRule.id));
        setPayoffRule(null);
        Alert.alert(
          'Payment already recorded today',
          'Only one payment transaction for this recurring item can be recorded per day.',
        );
      } else {
        Alert.alert('Payoff failed', message);
      }
    } finally {
      setBusyRuleId(null);
    }
  }

  async function deleteRule(rule: RecurringRule) {
    setBusyRuleId(rule.id);
    try {
      const { error } = await supabase.rpc('delete_recurring_rule', {
        p_rule_id: rule.id,
      });
      if (error) {
        Alert.alert('Delete failed', error.message);
        return;
      }
      try {
        await syncRecurring();
      } catch (error: unknown) {
        Alert.alert('Sync failed', error instanceof Error ? error.message : String(error));
      }
      await load();
    } catch (error: unknown) {
      Alert.alert('Delete failed', error instanceof Error ? error.message : String(error));
    } finally {
      setBusyRuleId(null);
    }
  }

  function confirmDelete(rule: RecurringRule) {
    Alert.alert(
      'Delete recurring item permanently?',
      `${rule.name}\nThis also deletes its generated transactions. This can’t be undone.`,
      [
      { text: 'Keep item', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void deleteRule(rule); } },
      ],
    );
  }

  function renderRule(item: RecurringRule, archived = false) {
    const amountValue = convertToCurrency(
      Number(item.amount),
      item.accounts?.currency,
      displayCurrency,
      cur,
    );
    const isIncome = item.kind === 'income';
    const accountName = item.accounts?.name ?? 'Account unavailable';
    const categoryName = item.categories?.name ?? 'Uncategorized';
    const paymentRecordedToday = todayPaymentRuleIds.has(item.id);
    const canRecordPayment = !archived &&
      item.active &&
      item.kind === 'expense' &&
      item.frequency === 'monthly' &&
      item.next_due > todayLocal() &&
      !paymentRecordedToday;
    return (
      <View style={[s.ruleCard, !item.active && s.ruleCardPaused, archived && s.ruleCardArchived]}>
        <View style={s.ruleTop}>
          <View style={[s.kindIcon, isIncome ? s.incomeIcon : s.expenseIcon]}>
            <Ionicons
              name={isIncome ? 'arrow-down-outline' : 'arrow-up-outline'}
              size={19}
              color={isIncome ? '#16845A' : '#D45B55'}
            />
          </View>
          <View style={s.ruleHeading}>
            <Text style={s.ruleName} numberOfLines={1}>{item.name}</Text>
            <Text style={s.ruleSubheading} numberOfLines={1}>
              {categoryName} · {item.frequency === 'weekly' ? 'Every week' : 'Every month'}
            </Text>
          </View>
          <Text style={[s.ruleAmount, isIncome ? s.incomeAmount : s.expenseAmount]}>
            {isIncome ? '+' : '−'}{formatMoney(amountValue, displayCurrency)}
          </Text>
        </View>

        <View style={s.ruleMeta}>
          <Ionicons name="wallet-outline" size={15} color="#858CA0" />
          <Text style={s.accountName} numberOfLines={1}>{accountName}</Text>
          <View style={s.statusBadge}>
            <View style={[s.statusDot, archived ? s.archivedDot : item.active ? s.activeDot : s.pausedDot]} />
            <Text style={archived ? s.archivedStatus : item.active ? s.activeStatus : s.pausedStatus}>
              {archived ? 'Archived' : item.active ? 'Active' : 'Paused'}
            </Text>
          </View>
        </View>

        <View style={s.ruleFooter}>
          <View style={s.nextDue}>
            <Text style={s.nextDueLabel}>
              {archived ? 'PAYMENTS' : item.active ? 'NEXT DUE' : 'NEXT DATE'}
            </Text>
            <Text style={s.nextDueDate}>
              {archived
                ? `${item.payments_made} of ${item.payment_limit} complete`
                : formatDueDate(item.next_due)}
            </Text>
          </View>
          <View style={s.ruleActions}>
            {archived ? (
              <Pressable
                onPress={() => confirmDelete(item)}
                disabled={busyRuleId === item.id}
                style={({ pressed }) => [s.deleteButton, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Delete archived ${item.name}`}
              >
                <Ionicons name="trash-outline" size={18} color="#D45B55" />
              </Pressable>
            ) : (
              <>
                <Text style={s.pauseLabel}>{item.active ? 'On' : 'Off'}</Text>
                <Switch
                  value={item.active}
                  onValueChange={(value) => { void toggle(item, value); }}
                  disabled={busyRuleId === item.id}
                  trackColor={{ false: '#D9DDE7', true: '#A8B0F0' }}
                  thumbColor={item.active ? '#5865D9' : '#FFFFFF'}
                  accessibilityLabel={`${item.active ? 'Pause' : 'Resume'} ${item.name}`}
                />
                <Pressable
                  onPress={() => confirmDelete(item)}
                  disabled={busyRuleId === item.id}
                  style={({ pressed }) => [s.deleteButton, pressed && s.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${item.name}`}
                >
                  <Ionicons name="trash-outline" size={18} color="#D45B55" />
                </Pressable>
              </>
            )}
          </View>
        </View>
        {canRecordPayment ? (
          <AnimatedPressable
            onPress={() => choosePayment(item)}
            disabled={busyRuleId === item.id}
            style={[s.markPaidButton, busyRuleId === item.id && s.disabledButton]}
            accessibilityRole="button"
            accessibilityLabel={`Record payment for ${item.name}`}
          >
            <Ionicons name="checkmark-circle-outline" size={18} color="#16845A" />
            <Text style={s.markPaidText}>
              {busyRuleId === item.id
                ? 'Recording payment...'
                : item.payment_limit === null ? 'Mark paid today' : 'Record payment'}
            </Text>
          </AnimatedPressable>
        ) : !archived && paymentRecordedToday && item.kind === 'expense' && item.frequency === 'monthly' ? (
          <View style={s.paidTodayNotice}>
            <Ionicons name="checkmark-circle" size={17} color="#16845A" />
            <Text style={s.paidTodayText}>Payment already recorded today</Text>
          </View>
        ) : null}
      </View>
    );
  }

  const visibleCategories = categories.filter((category) => category.kind === kind);
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const activeRules = rules.filter((rule) => !rule.archived_at);
  const archivedRules = rules.filter((rule) => !!rule.archived_at);
  const activeCount = activeRules.filter((rule) => rule.active).length;
  const pausedCount = activeRules.length - activeCount;
  const summaryText = activeCount > 0
    ? `${pausedCount ? `${pausedCount} paused · ` : ''}Due transactions are added automatically.`
    : pausedCount > 0
      ? `${pausedCount} paused · Turn an item back on to resume.`
      : 'Add a repeating bill or income to get started.';

  return (
    <SafeAreaView style={s.safeArea} edges={['top']}>
      <View style={s.screen}>
        <View style={s.header}>
          <View>
            <Text style={s.kicker}>BILLS & INCOME</Text>
            <Text style={s.title}>Recurring</Text>
          </View>
          <View style={s.headerActions}>
            <CurrencySelector />
            <AnimatedPressable
              onPress={openNew}
              style={s.addButton}
              accessibilityRole="button"
              accessibilityLabel="Add recurring item"
            >
              <Ionicons name="add" size={21} color="#FFFFFF" />
              <Text style={s.addButtonText}>Add</Text>
            </AnimatedPressable>
          </View>
        </View>

        <FlatList
          style={s.list}
          contentContainerStyle={activeRules.length === 0 ? s.emptyList : s.listContent}
          data={activeRules}
          keyExtractor={(rule) => rule.id}
          showsVerticalScrollIndicator={false}
          refreshing={loading && rules.length > 0}
          onRefresh={load}
          ListHeaderComponent={(
            <View>
              <View style={s.summaryCard}>
                <View style={s.summaryIcon}>
                  <Ionicons name="repeat-outline" size={21} color="#5865D9" />
                </View>
                <View style={s.summaryCopy}>
                  <Text style={s.summaryTitle}>
                    {activeCount} active {activeCount === 1 ? 'item' : 'items'}
                  </Text>
                  <Text style={s.summaryText}>{summaryText}</Text>
                </View>
              </View>
              <Text style={s.sectionTitle}>Your schedule</Text>
            </View>
          )}
          ListEmptyComponent={(
            <View style={s.emptyState}>
              {loading ? (
                <ActivityIndicator size="large" color="#5865D9" />
              ) : loadError ? (
                <>
                  <View style={s.emptyIcon}>
                    <Ionicons name="cloud-offline-outline" size={27} color="#D45B55" />
                  </View>
                  <Text style={s.emptyTitle}>Couldn’t load your schedule</Text>
                  <Text style={s.emptyCopy}>{loadError}</Text>
                  <AnimatedPressable onPress={() => { void load(); }} style={s.emptyButton} accessibilityRole="button">
                    <Ionicons name="refresh" size={17} color="#FFFFFF" />
                    <Text style={s.emptyButtonText}>Try again</Text>
                  </AnimatedPressable>
                </>
              ) : (
                <>
                  <View style={s.emptyIcon}>
                    <Ionicons name="calendar-outline" size={28} color="#5865D9" />
                  </View>
                  <Text style={s.emptyTitle}>
                    {archivedRules.length > 0 ? 'No active recurring items' : 'No recurring items yet'}
                  </Text>
                  <Text style={s.emptyCopy}>
                    {archivedRules.length > 0
                      ? 'Your completed payment plans are in Archived below.'
                      : 'Add a bill, subscription, or regular income to keep your transactions up to date.'}
                  </Text>
                  <AnimatedPressable onPress={openNew} style={s.emptyButton} accessibilityRole="button">
                    <Ionicons name="add" size={19} color="#FFFFFF" />
                    <Text style={s.emptyButtonText}>Add your first item</Text>
                  </AnimatedPressable>
                </>
              )}
            </View>
          )}
          renderItem={({ item }) => renderRule(item)}
          ListFooterComponent={archivedRules.length > 0 ? (
            <View style={s.archivedSection}>
              <Text style={s.archivedTitle}>Archived ({archivedRules.length})</Text>
              {archivedRules.map((item) => (
                <View key={item.id} style={s.archivedCard}>
                  {renderRule(item, true)}
                </View>
              ))}
            </View>
          ) : undefined}
        />
      </View>

      <Modal visible={show} animationType="slide" onRequestClose={closeForm}>
        <SafeAreaView style={s.modalSafeArea}>
          <KeyboardAvoidingView
            style={s.modalContent}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={s.modalHeader}>
              <View>
                <Text style={s.modalKicker}>SET IT AND FORGET IT</Text>
                <Text style={s.modalTitle}>New recurring item</Text>
              </View>
              <Pressable
                onPress={closeForm}
                disabled={saving}
                style={({ pressed }) => [s.closeButton, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Close form"
              >
                <Ionicons name="close" size={21} color="#525A70" />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={s.form}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={s.formLabel}>Type</Text>
              <View style={s.choiceRow}>
                <ChoiceChip
                  label="Expense"
                  icon="arrow-up-outline"
                  active={kind === 'expense'}
                  onPress={() => { setKind('expense'); setCategoryId(null); }}
                />
                <ChoiceChip
                  label="Income"
                  icon="arrow-down-outline"
                  active={kind === 'income'}
                  onPress={() => { setKind('income'); setCategoryId(null); setMonthsToPay(''); }}
                />
              </View>

              <Text style={s.formLabel}>Name</Text>
              <View style={s.inputShell}>
                <Ionicons name="document-text-outline" size={18} color="#7C8496" style={s.inputIcon} />
                <TextInput
                  style={s.input}
                  placeholder="e.g. Rent, Internet, Salary"
                  placeholderTextColor="#AEB6C5"
                  value={name}
                  onChangeText={setName}
                  returnKeyType="next"
                  accessibilityLabel="Recurring item name"
                />
              </View>

              <Text style={s.formLabel}>Amount</Text>
              <View style={s.amountShell}>
                <Text style={s.amountCurrency}>
                  {getCurrencySymbol(selectedAccount?.currency ?? displayCurrency)} {selectedAccount?.currency ?? displayCurrency}
                </Text>
                <TextInput
                  style={s.amountInput}
                  placeholder="0.00"
                  placeholderTextColor="#AEB6C5"
                  keyboardType="decimal-pad"
                  value={amount}
                  onChangeText={setAmount}
                  accessibilityLabel="Recurring amount"
                />
              </View>

              <Text style={s.formLabel}>Repeats</Text>
              <View style={s.choiceRow}>
                <ChoiceChip
                  label="Monthly"
                  icon="calendar-outline"
                  active={frequency === 'monthly'}
                  onPress={() => setFrequency('monthly')}
                />
                <ChoiceChip
                  label="Weekly"
                  icon="repeat-outline"
                  active={frequency === 'weekly'}
                  onPress={() => { setFrequency('weekly'); setMonthsToPay(''); }}
                />
              </View>

              {kind === 'expense' && frequency === 'monthly' ? (
                <>
                  <Text style={s.formLabel}>Number of months <Text style={s.optional}>(optional)</Text></Text>
                  <View style={s.inputShell}>
                    <Ionicons name="calendar-outline" size={18} color="#7C8496" style={s.inputIcon} />
                    <TextInput
                      style={s.input}
                      placeholder="Leave empty to repeat indefinitely"
                      placeholderTextColor="#AEB6C5"
                      keyboardType="number-pad"
                      value={monthsToPay}
                      onChangeText={setMonthsToPay}
                      accessibilityLabel="Number of monthly payments"
                    />
                  </View>
                  <Text style={s.helperText}>
                    The first due date counts as month 1. After the final payment, this item is archived.
                  </Text>
                </>
              ) : null}

              <Text style={s.formLabel}>Category <Text style={s.optional}>(optional)</Text></Text>
              <View style={s.choiceWrap}>
                {visibleCategories.map((category) => (
                  <ChoiceChip
                    key={category.id}
                    label={category.name}
                    icon="pricetag-outline"
                    active={categoryId === category.id}
                    onPress={() => setCategoryId(category.id)}
                  />
                ))}
                {visibleCategories.length === 0 ? (
                  <Text style={s.helperText}>No categories available for this type.</Text>
                ) : null}
              </View>

              <Text style={s.formLabel}>Account</Text>
              <View style={s.choiceWrap}>
                {accounts.map((account) => (
                  <ChoiceChip
                    key={account.id}
                    label={`${account.name} · ${account.currency}`}
                    icon="wallet-outline"
                    active={accountId === account.id}
                    onPress={() => setAccountId(account.id)}
                  />
                ))}
              </View>

              <Text style={s.formLabel}>First due date</Text>
              <View style={s.inputShell}>
                <Ionicons name="calendar-outline" size={18} color="#7C8496" style={s.inputIcon} />
                <TextInput
                  style={s.input}
                  value={start}
                  onChangeText={setStart}
                  autoCapitalize="none"
                  keyboardType="numbers-and-punctuation"
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#AEB6C5"
                  accessibilityLabel="First due date"
                />
                <AnimatedPressable
                  onPress={() => setShowDatePicker(true)}
                  style={s.calendarButton}
                  accessibilityRole="button"
                  accessibilityLabel="Open date picker"
                >
                  <Ionicons name="calendar" size={19} color="#5865D9" />
                </AnimatedPressable>
              </View>
              {showDatePicker ? (
                <View style={s.datePickerContainer}>
                  <DateTimePicker
                    value={dateFromInput(start)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    onValueChange={onDateValueChange}
                    onDismiss={() => setShowDatePicker(false)}
                  />
                  {Platform.OS === 'ios' ? (
                    <AnimatedPressable
                      onPress={() => setShowDatePicker(false)}
                      style={s.dateDoneButton}
                      accessibilityRole="button"
                    >
                      <Text style={s.dateDoneText}>Done</Text>
                    </AnimatedPressable>
                  ) : null}
                </View>
              ) : null}
              <Text style={s.helperText}>
                A past date creates any missed transactions when you save.
              </Text>

              <View style={s.reminderNote}>
                <Ionicons name="notifications-outline" size={18} color="#5865D9" />
                <Text style={s.reminderText}>
                  If notifications are allowed, reminders arrive at 9:00 AM the day before and on the due date.
                </Text>
              </View>

              <AnimatedPressable
                onPress={() => { void create(); }}
                disabled={saving}
                style={[s.saveButton, saving && s.disabledButton]}
                accessibilityRole="button"
                accessibilityLabel="Save recurring item"
              >
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />}
                <Text style={s.saveButtonText}>{saving ? 'Saving...' : 'Save recurring item'}</Text>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={closeForm}
                disabled={saving}
                style={s.cancelButton}
                accessibilityRole="button"
              >
                <Text style={s.cancelText}>Cancel</Text>
              </AnimatedPressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={!!paymentChoiceRule}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (busyRuleId !== paymentChoiceRule?.id) setPaymentChoiceRule(null);
        }}
      >
        <KeyboardAvoidingView
          style={s.payoffOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={busyRuleId === paymentChoiceRule?.id}
            onPress={() => setPaymentChoiceRule(null)}
          />
          {paymentChoiceRule ? (
            <View style={s.paymentChoiceSheet}>
              <View style={s.sheetHandle} />
              <View style={s.paymentHeader}>
                <View style={s.paymentHeaderCopy}>
                  <Text style={s.modalKicker}>RECURRING PAYMENT</Text>
                  <Text style={s.payoffTitle}>Record payment</Text>
                </View>
                <Pressable
                  onPress={() => setPaymentChoiceRule(null)}
                  disabled={busyRuleId === paymentChoiceRule.id}
                  style={({ pressed }) => [s.closeButton, pressed && s.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Close payment options"
                >
                  <Ionicons name="close" size={21} color="#525A70" />
                </Pressable>
              </View>

              <View style={s.paymentSummary}>
                <View style={s.paymentSummaryIcon}>
                  <Ionicons name="receipt-outline" size={20} color="#5865D9" />
                </View>
                <View style={s.paymentSummaryCopy}>
                  <Text style={s.paymentSummaryName} numberOfLines={1}>{paymentChoiceRule.name}</Text>
                  <Text style={s.paymentSummaryMeta}>
                    Next due {formatDueDate(paymentChoiceRule.next_due)}
                  </Text>
                  {paymentChoiceRule.payment_limit !== null ? (
                    <Text style={s.paymentSummaryMeta}>
                      {Math.max(paymentChoiceRule.payment_limit - paymentChoiceRule.payments_made, 0)} installments remaining
                    </Text>
                  ) : null}
                </View>
                <Text style={s.paymentSummaryAmount}>
                  {formatMoney(
                    Number(paymentChoiceRule.amount),
                    paymentChoiceRule.accounts?.currency ?? displayCurrency,
                  )}
                </Text>
              </View>

              <AnimatedPressable
                onPress={() => { void markPaidEarly(paymentChoiceRule); }}
                disabled={busyRuleId === paymentChoiceRule.id}
                style={[s.paymentOption, busyRuleId === paymentChoiceRule.id && s.disabledButton]}
                accessibilityRole="button"
                accessibilityLabel="Record this month only"
              >
                <View style={[s.paymentOptionIcon, s.monthPaymentIcon]}>
                  <Ionicons name="calendar-outline" size={20} color="#5865D9" />
                </View>
                <View style={s.paymentOptionCopy}>
                  <Text style={s.paymentOptionTitle}>This month only</Text>
                  <Text style={s.paymentOptionDescription}>
                    Record one installment today and continue the schedule.
                  </Text>
                </View>
                {busyRuleId === paymentChoiceRule.id ? (
                  <ActivityIndicator color="#5865D9" />
                ) : (
                  <Ionicons name="chevron-forward" size={19} color="#9AA1B1" />
                )}
              </AnimatedPressable>

              {paymentChoiceRule.payment_limit !== null ? (
                <AnimatedPressable
                  onPress={() => {
                    setPaymentChoiceRule(null);
                    setPayoffRule(paymentChoiceRule);
                    setPayoffAmount('');
                  }}
                  disabled={busyRuleId === paymentChoiceRule.id}
                  style={s.paymentOption}
                  accessibilityRole="button"
                  accessibilityLabel="Pay off in full"
                >
                  <View style={[s.paymentOptionIcon, s.fullPaymentIcon]}>
                    <Ionicons name="checkmark-done-outline" size={21} color="#16845A" />
                  </View>
                  <View style={s.paymentOptionCopy}>
                    <Text style={s.paymentOptionTitle}>Pay off in full</Text>
                    <Text style={s.paymentOptionDescription}>
                      Enter the payoff amount and archive the remaining plan.
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={19} color="#9AA1B1" />
                </AnimatedPressable>
              ) : null}

              <AnimatedPressable
                onPress={() => setPaymentChoiceRule(null)}
                disabled={busyRuleId === paymentChoiceRule.id}
                style={s.paymentCancel}
                accessibilityRole="button"
              >
                <Text style={s.cancelText}>Cancel</Text>
              </AnimatedPressable>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={!!payoffRule}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (busyRuleId !== payoffRule?.id) setPayoffRule(null);
        }}
      >
        <KeyboardAvoidingView
          style={s.payoffOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={busyRuleId === payoffRule?.id}
            onPress={() => setPayoffRule(null)}
          />
          <View style={s.payoffSheet}>
            <View style={s.sheetHandle} />
            <View style={s.paymentHeader}>
              <View style={s.paymentHeaderCopy}>
                <Text style={s.modalKicker}>PAYMENT OPTION</Text>
                <Text style={s.payoffTitle}>Pay off in full</Text>
              </View>
              <Pressable
                onPress={() => setPayoffRule(null)}
                disabled={busyRuleId === payoffRule?.id}
                style={({ pressed }) => [s.closeButton, pressed && s.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Close payoff form"
              >
                <Ionicons name="close" size={21} color="#525A70" />
              </Pressable>
            </View>
            {payoffRule ? (
              <View style={s.paymentSummary}>
                <View style={[s.paymentSummaryIcon, s.fullPaymentIcon]}>
                  <Ionicons name="checkmark-done-outline" size={21} color="#16845A" />
                </View>
                <View style={s.paymentSummaryCopy}>
                  <Text style={s.paymentSummaryName} numberOfLines={1}>{payoffRule.name}</Text>
                  <Text style={s.paymentSummaryMeta}>
                    {payoffRule.payment_limit === null
                      ? 'Payment plan'
                      : `${Math.max(payoffRule.payment_limit - payoffRule.payments_made, 0)} installments remaining`}
                  </Text>
                </View>
                <Text style={s.paymentSummaryAmount}>
                  {payoffRule.accounts?.currency ?? displayCurrency}
                </Text>
              </View>
            ) : null}
            <Text style={s.payoffCopy}>
              Enter the total amount you paid. It will be recorded today and the plan will be archived.
            </Text>
            <View style={s.amountShell}>
              <Text style={s.amountCurrency}>
                {getCurrencySymbol(payoffRule?.accounts?.currency ?? displayCurrency)}{' '}
                {payoffRule?.accounts?.currency ?? displayCurrency}
              </Text>
              <TextInput
                style={s.amountInput}
                placeholder="0.00"
                placeholderTextColor="#AEB6C5"
                keyboardType="decimal-pad"
                value={payoffAmount}
                onChangeText={setPayoffAmount}
                accessibilityLabel="Full payoff amount"
              />
            </View>
            <AnimatedPressable
              onPress={() => { void payOffInFull(); }}
              disabled={!payoffRule || busyRuleId === payoffRule.id}
              style={[s.saveButton, busyRuleId === payoffRule?.id && s.disabledButton]}
              accessibilityRole="button"
              accessibilityLabel="Save full payoff"
            >
              <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
              <Text style={s.saveButtonText}>
                {busyRuleId === payoffRule?.id ? 'Recording...' : 'Record payoff'}
              </Text>
            </AnimatedPressable>
            <AnimatedPressable
              onPress={() => setPayoffRule(null)}
              disabled={busyRuleId === payoffRule?.id}
              style={s.cancelButton}
              accessibilityRole="button"
            >
              <Text style={s.cancelText}>Cancel</Text>
            </AnimatedPressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: { backgroundColor: '#F6F7FB', flex: 1 },
  screen: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  kicker: { color: '#5865D9', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 4 },
  title: { color: '#20263B', fontSize: 27, fontWeight: '800', letterSpacing: -0.5 },
  addButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 13, flexDirection: 'row', height: 42, justifyContent: 'center', paddingHorizontal: 12 },
  addButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginLeft: 3 },
  list: { flex: 1 },
  listContent: { paddingBottom: 28 },
  emptyList: { flexGrow: 1, paddingBottom: 24 },
  summaryCard: { alignItems: 'center', backgroundColor: '#EEF0FF', borderColor: '#E2E5FF', borderRadius: 17, borderWidth: 1, flexDirection: 'row', marginBottom: 23, padding: 15 },
  summaryIcon: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  summaryCopy: { flex: 1, marginLeft: 12 },
  summaryTitle: { color: '#303755', fontSize: 14, fontWeight: '800' },
  summaryText: { color: '#697187', fontSize: 12, lineHeight: 17, marginTop: 3 },
  sectionTitle: { color: '#343B53', fontSize: 17, fontWeight: '800', marginBottom: 11 },
  emptyState: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 35 },
  emptyIcon: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 24, height: 62, justifyContent: 'center', marginBottom: 15, width: 62 },
  emptyTitle: { color: '#20263B', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyCopy: { color: '#737B8F', fontSize: 13, lineHeight: 19, marginTop: 7, maxWidth: 290, textAlign: 'center' },
  emptyButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 13, flexDirection: 'row', marginTop: 19, minHeight: 46, paddingHorizontal: 16 },
  emptyButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginLeft: 6 },
  ruleCard: { backgroundColor: '#FFFFFF', borderColor: '#EAECF2', borderRadius: 17, borderWidth: 1, marginBottom: 12, padding: 15 },
  ruleCardPaused: { backgroundColor: '#FBFBFD' },
  ruleCardArchived: { backgroundColor: '#FBFBFD' },
  ruleTop: { alignItems: 'center', flexDirection: 'row' },
  kindIcon: { alignItems: 'center', borderRadius: 13, height: 43, justifyContent: 'center', width: 43 },
  expenseIcon: { backgroundColor: '#FDE9E6' },
  incomeIcon: { backgroundColor: '#E1F5EB' },
  ruleHeading: { flex: 1, marginLeft: 11, minWidth: 0 },
  ruleName: { color: '#252B40', fontSize: 15, fontWeight: '800' },
  ruleSubheading: { color: '#858CA0', fontSize: 12, marginTop: 4 },
  ruleAmount: { fontSize: 15, fontWeight: '800', marginLeft: 8 },
  incomeAmount: { color: '#16845A' },
  expenseAmount: { color: '#D45B55' },
  ruleMeta: { alignItems: 'center', flexDirection: 'row', marginTop: 13 },
  accountName: { color: '#727A8D', flex: 1, fontSize: 12, marginLeft: 6 },
  statusBadge: { alignItems: 'center', backgroundColor: '#F5F6F9', borderRadius: 10, flexDirection: 'row', paddingHorizontal: 9, paddingVertical: 5 },
  statusDot: { borderRadius: 4, height: 7, marginRight: 6, width: 7 },
  activeDot: { backgroundColor: '#16845A' },
  pausedDot: { backgroundColor: '#A0A6B6' },
  activeStatus: { color: '#16845A', fontSize: 11, fontWeight: '700' },
  pausedStatus: { color: '#737B8F', fontSize: 11, fontWeight: '700' },
  archivedDot: { backgroundColor: '#5865D9' },
  archivedStatus: { color: '#5865D9', fontSize: 11, fontWeight: '700' },
  ruleFooter: { alignItems: 'center', borderTopColor: '#F0F1F5', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 13, paddingTop: 11 },
  nextDue: { flex: 1 },
  nextDueLabel: { color: '#9299AA', fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  nextDueDate: { color: '#303750', fontSize: 13, fontWeight: '700', marginTop: 3 },
  ruleActions: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  pauseLabel: { color: '#7C8496', fontSize: 11, fontWeight: '700' },
  deleteButton: { alignItems: 'center', backgroundColor: '#FFF0EF', borderRadius: 10, height: 36, justifyContent: 'center', marginLeft: 4, width: 36 },
  markPaidButton: { alignItems: 'center', backgroundColor: '#DDF5EA', borderRadius: 12, flexDirection: 'row', justifyContent: 'center', marginTop: 12, minHeight: 43 },
  markPaidText: { color: '#16845A', fontSize: 13, fontWeight: '800', marginLeft: 6 },
  paidTodayNotice: { alignItems: 'center', backgroundColor: '#EFF8F3', borderRadius: 12, flexDirection: 'row', justifyContent: 'center', marginTop: 12, minHeight: 43 },
  paidTodayText: { color: '#16845A', fontSize: 12, fontWeight: '700', marginLeft: 6 },
  payoffOverlay: { backgroundColor: 'rgba(24, 29, 49, 0.48)', flex: 1, justifyContent: 'flex-end' },
  paymentChoiceSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 16 },
  sheetHandle: { alignSelf: 'center', backgroundColor: '#DDE1EC', borderRadius: 3, height: 5, marginBottom: 18, width: 42 },
  paymentHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  paymentHeaderCopy: { flex: 1 },
  paymentSummary: { alignItems: 'center', backgroundColor: '#F6F7FB', borderColor: '#EAECF2', borderRadius: 15, borderWidth: 1, flexDirection: 'row', marginBottom: 14, padding: 13 },
  paymentSummaryIcon: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  paymentSummaryCopy: { flex: 1, marginLeft: 11 },
  paymentSummaryName: { color: '#252B40', fontSize: 14, fontWeight: '800' },
  paymentSummaryMeta: { color: '#7C8496', fontSize: 11, marginTop: 3 },
  paymentSummaryAmount: { color: '#D45B55', fontSize: 13, fontWeight: '800', marginLeft: 8 },
  paymentOption: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E4E7EF', borderRadius: 15, borderWidth: 1, flexDirection: 'row', marginTop: 9, minHeight: 76, padding: 12 },
  paymentOptionIcon: { alignItems: 'center', borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  monthPaymentIcon: { backgroundColor: '#EEF0FF' },
  fullPaymentIcon: { backgroundColor: '#DDF5EA' },
  paymentOptionCopy: { flex: 1, marginHorizontal: 11 },
  paymentOptionTitle: { color: '#29304A', fontSize: 13, fontWeight: '800' },
  paymentOptionDescription: { color: '#737B8F', fontSize: 11, lineHeight: 16, marginTop: 4 },
  paymentCancel: { alignItems: 'center', paddingVertical: 14 },
  payoffSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 12 },
  payoffTitle: { color: '#20263B', fontSize: 22, fontWeight: '800', marginBottom: 6 },
  payoffCopy: { color: '#737B8F', fontSize: 13, lineHeight: 19, marginBottom: 12 },
  archivedSection: { marginTop: 16 },
  archivedTitle: { color: '#343B53', fontSize: 17, fontWeight: '800', marginBottom: 11 },
  archivedCard: { marginBottom: 2 },
  pressed: { opacity: 0.75 },
  modalSafeArea: { backgroundColor: '#FFFFFF', flex: 1 },
  modalContent: { flex: 1 },
  modalHeader: { alignItems: 'center', borderBottomColor: '#F0F1F5', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 15 },
  modalKicker: { color: '#5865D9', fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginBottom: 4 },
  modalTitle: { color: '#20263B', fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  closeButton: { alignItems: 'center', backgroundColor: '#F1F2F7', borderRadius: 11, height: 38, justifyContent: 'center', width: 38 },
  form: { padding: 22, paddingBottom: 30 },
  formLabel: { color: '#343B53', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  optional: { color: '#A0A6B6', fontWeight: '500' },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 15 },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 15 },
  choiceChip: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#E1E4ED', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
  choiceChipActive: { backgroundColor: '#5865D9', borderColor: '#5865D9' },
  choiceText: { color: '#697187', fontSize: 13, fontWeight: '700' },
  choiceTextActive: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  inputShell: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#E4E7EF', borderRadius: 13, borderWidth: 1, flexDirection: 'row', marginBottom: 15, minHeight: 52 },
  inputIcon: { marginLeft: 15 },
  input: { color: '#252B40', flex: 1, fontSize: 15, minHeight: 50, paddingHorizontal: 12 },
  amountShell: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#DCE0EB', borderRadius: 15, borderWidth: 1, flexDirection: 'row', marginBottom: 15, minHeight: 64, paddingHorizontal: 15 },
  amountCurrency: { color: '#5865D9', fontSize: 13, fontWeight: '800', marginRight: 10 },
  amountInput: { color: '#20263B', flex: 1, fontSize: 27, fontWeight: '800', paddingVertical: 8 },
  calendarButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, height: 38, justifyContent: 'center', marginRight: 7, width: 38 },
  datePickerContainer: { backgroundColor: '#F8F9FC', borderColor: '#E4E7EF', borderRadius: 13, borderWidth: 1, marginBottom: 12, overflow: 'hidden' },
  dateDoneButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, justifyContent: 'center', margin: 10, minHeight: 42 },
  dateDoneText: { color: '#5865D9', fontSize: 14, fontWeight: '800' },
  helperText: { color: '#858CA0', fontSize: 12, lineHeight: 17, marginBottom: 14 },
  reminderNote: { alignItems: 'center', backgroundColor: '#F1F2FF', borderRadius: 13, flexDirection: 'row', gap: 10, marginBottom: 16, padding: 13 },
  reminderText: { color: '#586078', flex: 1, fontSize: 12, lineHeight: 17 },
  saveButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 14, flexDirection: 'row', justifyContent: 'center', marginTop: 3, minHeight: 53 },
  saveButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginLeft: 8 },
  cancelButton: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: '#697187', fontSize: 14, fontWeight: '700' },
  disabledButton: { opacity: 0.65 },
});
