import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Alert, FlatList, Modal, Pressable, StyleSheet } from 'react-native';
import { AnimatedView, Pressable as ThemedPressable, SafeAreaView, Text, View } from '../components/ThemedNative';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { ensureDefaultCategories } from '../lib/categories';
import { CurrencyInfo, convertToCurrency, formatMoney, loadCurrency } from '../lib/currency';
import { MONTH_NAMES, monthStart, nextMonth, prevMonth } from '../lib/dates';
import AddTransactionModal from '../components/AddTransactionsModal';
import AnimatedPressable from '../components/AnimatedPressable';
import SwipeableDeleteRow from '../components/SwipeableDeleteRow';
import UndoToast from '../components/UndoToast';
import { CurrencySelector, useDisplayCurrency } from '../components/DisplayCurrency';
import { Account, Category, Transaction } from '../types';

export default function TransactionsScreen() {
  const { currency: displayCurrency } = useDisplayCurrency();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [cur, setCur] = useState<CurrencyInfo>({ base: 'PHP', rates: {} });
  const [showAdd, setShowAdd] = useState(false);
  const [addModalKey, setAddModalKey] = useState(0);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(new Date().getFullYear());
  const [deletedTarget, setDeletedTarget] = useState<Transaction | null>(null);
  const [introProgress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(introProgress, {
      duration: 260,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [introProgress]);
  const [ym, setYm] = useState(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });

  const load = useCallback(async () => {
    try {
      await ensureDefaultCategories();
      const start = monthStart(ym.y, ym.m);
      const end = nextMonth(ym.y, ym.m);
      const [tx, acc, cat] = await Promise.all([
        supabase
          .from('transactions')
          .select('*, categories(name), accounts(name, currency)')
          .is('deleted_at', null)
          .gte('occurred_on', start)
          .lt('occurred_on', monthStart(end.y, end.m))
          .order('occurred_on', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('accounts').select('*').is('deleted_at', null).order('created_at'),
        supabase.from('categories').select('*').is('deleted_at', null).order('name'),
      ]);
      const err = tx.error || acc.error || cat.error;
      if (err) return Alert.alert('Load failed', err.message);
      setTransactions(tx.data as unknown as Transaction[]);
      setAccounts(acc.data as Account[]);
      setCategories(cat.data as Category[]);
      setCur(await loadCurrency());
    } finally {
      setInitialLoading(false);
    }
  }, [ym]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of transactions) {
      if (t.transfer_id) continue;
      const v = convertToCurrency(Number(t.amount), t.accounts?.currency, displayCurrency, cur);
      if (t.kind === 'income') income += v;
      else expense += v;
    }
    return { income, expense, net: income - expense };
  }, [transactions, cur, displayCurrency]);
  const visibleTransactions = transactions.filter((transaction) =>
    !transaction.transfer_id || transaction.kind === 'expense'
  );

  function openAdd() {
    if (accounts.length === 0) {
      return Alert.alert('No account yet', 'Add an account first (More → Accounts).');
    }
    setAddModalKey((current) => current + 1);
    setShowAdd(true);
  }

  function openMonthPicker() {
    setPickerYear(ym.y);
    setShowMonthPicker(true);
  }

  async function deleteTransaction(target: Transaction) {
    setTransactions((current) => current.filter((item) =>
      target.transfer_id ? item.transfer_id !== target.transfer_id : item.id !== target.id
    ));
    setDeletedTarget(target);
    const now = new Date().toISOString();
    let query = supabase
      .from('transactions')
      .update({ deleted_at: now, updated_at: now })
      .is('deleted_at', null);
    query = target.transfer_id
      ? query.eq('transfer_id', target.transfer_id)
      : query.eq('id', target.id);
    const { error } = await query;
    if (error) {
      setDeletedTarget(null);
      load();
      Alert.alert('Delete failed', error.message);
    }
  }

  async function undoDeleteTransaction() {
    if (!deletedTarget) return;
    const target = deletedTarget;
    setDeletedTarget(null);
    let query = supabase
      .from('transactions')
      .update({ deleted_at: null, updated_at: new Date().toISOString() });
    query = target.transfer_id
      ? query.eq('transfer_id', target.transfer_id)
      : query.eq('id', target.id);
    const { error } = await query;
    if (error) {
      Alert.alert('Could not undo', error.message);
      return;
    }
    load();
  }

  return (
    <SafeAreaView style={s.safeArea} edges={['top']}>
      <View style={s.box}>
        <View style={s.header}>
          <View>
            <Text style={s.kicker}>YOUR MONEY ACTIVITY</Text>
            <Text style={s.title}>Transactions</Text>
          </View>
          <AnimatedPressable onPress={openAdd} style={s.headerAction} accessibilityRole="button" accessibilityLabel="Add transaction or transfer">
            <Ionicons name="add" size={25} color="#FFFFFF" />
          </AnimatedPressable>
        </View>

        {initialLoading ? (
          <View style={[s.summaryCard, s.summarySkeleton]} accessibilityLabel="Loading transaction summary">
            <View style={s.summaryHeading}>
              <View style={[s.skeletonBar, s.skeletonOnDark, s.skeletonSummaryLabel]} />
              <View style={[s.skeletonBar, s.skeletonOnDark, s.skeletonCurrency]} />
            </View>
            <View style={[s.skeletonBar, s.skeletonOnDark, s.skeletonNetAmount]} />
            <View style={s.summaryDivider} />
            <View style={s.totals}>
              {[0, 1].map((item) => (
                <View key={item} style={s.totalBlock}>
                  <View style={[s.skeletonCircle, s.skeletonTotalIcon]} />
                  <View>
                    <View style={[s.skeletonBar, s.skeletonOnDark, s.skeletonTotalLabel]} />
                    <View style={[s.skeletonBar, s.skeletonOnDark, s.skeletonTotalAmount]} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <AnimatedView style={[s.summaryCard, {
            opacity: introProgress,
            transform: [{
              translateY: introProgress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }),
            }],
          }]}>
            <View style={s.summaryHeading}>
              <Text style={s.summaryLabel}>NET THIS PERIOD</Text>
              <CurrencySelector />
            </View>
            <Text style={[s.netAmount, totals.net < 0 && s.negativeAmount]}>
              {totals.net < 0 ? '-' : ''}{formatMoney(totals.net, displayCurrency)}
            </Text>
            <View style={s.summaryDivider} />
            <View style={s.totals}>
              <View style={s.totalBlock}>
                <View style={[s.totalIcon, s.incomeIcon]}>
                  <Ionicons name="arrow-down" size={15} color="#16845A" />
                </View>
                <View>
                  <Text style={s.sub}>Income</Text>
                  <Text style={[s.num, s.incomeText]}>{formatMoney(totals.income, displayCurrency)}</Text>
                </View>
              </View>
              <View style={s.totalBlock}>
                <View style={[s.totalIcon, s.expenseIcon]}>
                  <Ionicons name="arrow-up" size={15} color="#D45B55" />
                </View>
                <View>
                  <Text style={s.sub}>Expenses</Text>
                  <Text style={[s.num, s.expenseText]}>{formatMoney(totals.expense, displayCurrency)}</Text>
                </View>
              </View>
            </View>
          </AnimatedView>
        )}

        <View style={s.monthSelector}>
          <AnimatedPressable
            onPress={() => setYm((current) => prevMonth(current.y, current.m))}
            style={s.monthButton}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={19} color="#5865D9" />
          </AnimatedPressable>
          <AnimatedPressable onPress={openMonthPicker} style={s.monthLabel} accessibilityRole="button"
            accessibilityLabel={`Choose month, currently ${MONTH_NAMES[ym.m]} ${ym.y}`}>
            <Text style={s.monthKicker}>SHOWING TRANSACTIONS FOR</Text>
            <View style={s.monthTextRow}>
              <Text style={s.monthText}>{MONTH_NAMES[ym.m]} {ym.y}</Text>
              <Ionicons name="chevron-down" size={16} color="#5865D9" />
            </View>
          </AnimatedPressable>
          <AnimatedPressable
            onPress={() => setYm((current) => nextMonth(current.y, current.m))}
            style={s.monthButton}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={19} color="#5865D9" />
          </AnimatedPressable>
        </View>

        <AnimatedPressable onPress={openAdd} style={s.addButton} accessibilityRole="button">
          <Ionicons name="add-circle-outline" size={21} color="#FFFFFF" />
          <Text style={s.addButtonText}>Add transaction or transfer</Text>
        </AnimatedPressable>

        <View style={s.listHeader}>
          <Text style={s.sectionTitle}>Recent activity</Text>
          {initialLoading ? (
            <View style={[s.skeletonBar, s.skeletonCount]} />
          ) : (
            <Text style={s.count}>{visibleTransactions.length} {visibleTransactions.length === 1 ? 'entry' : 'entries'}</Text>
          )}
        </View>

        {initialLoading ? (
          <View style={s.skeletonList} accessibilityLabel="Loading transactions">
            {[0, 1, 2, 3].map((item) => (
              <View key={item} style={[s.item, s.skeletonTransaction]}>
                <View style={[s.skeletonCircle, s.skeletonCategoryIcon]} />
                <View style={s.skeletonInfo}>
                  <View style={[s.skeletonBar, s.skeletonTransactionTitle]} />
                  <View style={[s.skeletonBar, s.skeletonTransactionSubtitle]} />
                </View>
                <View style={s.skeletonAmount}>
                  <View style={[s.skeletonBar, s.skeletonAmountValue]} />
                  <View style={[s.skeletonBar, s.skeletonAmountCurrency]} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <FlatList
            style={s.list}
            contentContainerStyle={visibleTransactions.length === 0 ? s.emptyList : undefined}
            data={visibleTransactions}
            keyExtractor={(t) => t.id}
            renderItem={({ item }) => {
              const isTransfer = Boolean(item.transfer_id);
              const isIncome = item.kind === 'income';
              const destination = isTransfer
                ? transactions.find((transaction) =>
                  transaction.transfer_id === item.transfer_id && transaction.kind === 'income'
                )
                : undefined;
              return (
                <SwipeableDeleteRow onDelete={() => deleteTransaction(item)} label="Delete">
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={isTransfer
                      ? `Transfer from ${item.accounts?.name ?? 'unknown account'} to ${destination?.accounts?.name ?? 'unknown account'}`
                      : `${item.categories?.name ?? 'Uncategorized'}, ${isIncome ? 'income' : 'expense'}`}>
                    <View style={s.item}>
                    <View style={[s.categoryIcon, isTransfer ? s.transferIcon : isIncome ? s.incomeIcon : s.expenseIcon]}>
                      <Ionicons name={isTransfer ? 'swap-horizontal' : isIncome ? 'arrow-down' : 'arrow-up'} size={18}
                        color={isTransfer ? '#5865D9' : isIncome ? '#16845A' : '#D45B55'} />
                    </View>
                    <View style={s.itemInfo}>
                      <Text style={s.itemTitle}>{isTransfer ? 'Transfer' : item.categories?.name ?? 'Uncategorized'}</Text>
                      <Text style={s.sub} numberOfLines={1}>
                        {isTransfer
                          ? `${item.accounts?.name ?? 'Unknown account'} → ${destination?.accounts?.name ?? 'Unknown account'} · ${item.occurred_on}`
                          : `${item.accounts?.name ?? 'Unknown account'} · ${item.occurred_on}`}
                      </Text>
                      {item.note ? <Text style={s.note} numberOfLines={1}>{item.note}</Text> : null}
                    </View>
                    <View style={s.amountBlock}>
                      <Text style={[s.amount, isTransfer ? s.transferText : isIncome ? s.incomeText : s.expenseText]}>
                        {isTransfer ? '' : isIncome ? '+' : '-'}{formatMoney(
                          convertToCurrency(Number(item.amount), item.accounts?.currency, displayCurrency, cur),
                          displayCurrency,
                        )}
                      </Text>
                      <Text style={s.currencyCode}>{displayCurrency}</Text>
                    </View>
                    </View>
                  </Pressable>
                </SwipeableDeleteRow>
              );
            }}
            ListEmptyComponent={
              <View style={s.emptyState}>
                <View style={s.emptyIcon}><Ionicons name="receipt-outline" size={26} color="#5865D9" /></View>
                <Text style={s.emptyTitle}>No transactions yet</Text>
                <Text style={s.emptyText}>Add your first expense, income, or transfer to start seeing your money story here.</Text>
                <AnimatedPressable onPress={openAdd} style={s.emptyAction} accessibilityRole="button">
                  <Text style={s.emptyActionText}>Add your first transaction</Text>
                </AnimatedPressable>
              </View>
            }
          />
        )}
      </View>

      <AddTransactionModal
        key={addModalKey}
        visible={showAdd}
        accounts={accounts}
        categories={categories}
        onClose={() => setShowAdd(false)}
        onSaved={load}
      />

      <UndoToast
        visible={deletedTarget !== null}
        message={deletedTarget
          ? deletedTarget.transfer_id ? 'Transfer deleted' : `${deletedTarget.categories?.name ?? 'Transaction'} deleted`
          : 'Transaction deleted'}
        onUndo={undoDeleteTransaction}
        onDismiss={() => setDeletedTarget(null)}
      />

      <Modal
        visible={showMonthPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMonthPicker(false)}
      >
        <Pressable style={s.modalOverlay} onPress={() => setShowMonthPicker(false)}>
          <ThemedPressable style={s.monthPickerCard} onPress={(event) => event.stopPropagation()}>
            <View style={s.pickerHeader}>
              <Text style={s.pickerTitle}>Choose a month</Text>
              <Pressable onPress={() => setShowMonthPicker(false)} style={s.closeButton}
                accessibilityRole="button" accessibilityLabel="Close month picker">
                <Ionicons name="close" size={21} color="#697187" />
              </Pressable>
            </View>

            <View style={s.yearSelector}>
              <Pressable onPress={() => setPickerYear((year) => year - 1)} style={s.yearButton}
                accessibilityRole="button" accessibilityLabel="Previous year">
                <Ionicons name="chevron-back" size={18} color="#5865D9" />
              </Pressable>
              <Text style={s.yearText}>{pickerYear}</Text>
              <Pressable onPress={() => setPickerYear((year) => year + 1)} style={s.yearButton}
                accessibilityRole="button" accessibilityLabel="Next year">
                <Ionicons name="chevron-forward" size={18} color="#5865D9" />
              </Pressable>
            </View>

            <View style={s.monthGrid}>
              {MONTH_NAMES.map((month, index) => {
                const active = ym.y === pickerYear && ym.m === index;
                return (
                  <ThemedPressable
                    key={month}
                    onPress={() => {
                      setYm({ y: pickerYear, m: index });
                      setShowMonthPicker(false);
                    }}
                    style={[s.monthOption, active && s.monthOptionActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`${month} ${pickerYear}`}
                  >
                    <Text style={[s.monthOptionText, active && s.monthOptionTextActive]}>
                      {month.slice(0, 3)}
                    </Text>
                  </ThemedPressable>
                );
              })}
            </View>
          </ThemedPressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: { backgroundColor: '#F6F7FB', flex: 1 },
  box: { flex: 1, paddingHorizontal: 20 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 20, paddingTop: 18 },
  kicker: { color: '#5865D9', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  title: { color: '#20263B', fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  headerAction: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 15, height: 46, justifyContent: 'center', width: 46 },
  summaryCard: { backgroundColor: '#29304A', borderRadius: 22, padding: 20 },
  summarySkeleton: { minHeight: 195 },
  summaryHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  summaryLabel: { color: '#AEB6D4', fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  currency: { color: '#C9CEE1', fontSize: 12 },
  skeletonBar: { backgroundColor: '#E2E5EE', borderRadius: 6 },
  skeletonCircle: { backgroundColor: '#E2E5EE', borderRadius: 99 },
  skeletonOnDark: { backgroundColor: '#4A5271' },
  skeletonSummaryLabel: { height: 11, width: 122 },
  skeletonCurrency: { height: 12, width: 48 },
  skeletonNetAmount: { height: 36, marginTop: 8, width: 158 },
  skeletonTotalIcon: { height: 30, marginRight: 9, width: 30 },
  skeletonTotalLabel: { height: 10, width: 48 },
  skeletonTotalAmount: { height: 14, marginTop: 5, width: 80 },
  netAmount: { color: '#FFFFFF', fontSize: 32, fontWeight: '800', letterSpacing: -0.5, marginTop: 8 },
  negativeAmount: { color: '#FFB0A9' },
  summaryDivider: { backgroundColor: '#4A5271', height: 1, marginVertical: 17 },
  totals: { flexDirection: 'row', justifyContent: 'space-between' },
  totalBlock: { alignItems: 'center', flexDirection: 'row', minWidth: '45%' },
  totalIcon: { alignItems: 'center', borderRadius: 10, height: 30, justifyContent: 'center', marginRight: 9, width: 30 },
  incomeIcon: { backgroundColor: '#DDF5EA' },
  expenseIcon: { backgroundColor: '#FDE5E2' },
  transferIcon: { backgroundColor: '#E9EBFF' },
  num: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  incomeText: { color: '#16845A' },
  expenseText: { color: '#D45B55' },
  transferText: { color: '#5865D9' },
  sub: { color: '#AEB6D4', fontSize: 12 },
  monthSelector: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E8EAF1', borderRadius: 16, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, padding: 8 },
  monthButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, height: 38, justifyContent: 'center', width: 38 },
  monthLabel: { alignItems: 'center' },
  monthKicker: { color: '#8A91A4', fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  monthTextRow: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  monthText: { color: '#29304A', fontSize: 16, fontWeight: '800', marginTop: 3 },
  addButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 14, flexDirection: 'row', justifyContent: 'center', marginTop: 14, minHeight: 50 },
  addButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginLeft: 8 },
  pressed: { opacity: 0.78 },
  listHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9, marginTop: 25 },
  sectionTitle: { color: '#29304A', fontSize: 18, fontWeight: '800' },
  count: { color: '#8A91A4', fontSize: 12 },
  skeletonCount: { height: 12, width: 56 },
  list: { flex: 1 },
  skeletonList: { flex: 1 },
  skeletonTransaction: { marginBottom: 10 },
  skeletonCategoryIcon: { height: 42, marginRight: 11, width: 42 },
  skeletonInfo: { flex: 1, minWidth: 0 },
  skeletonTransactionTitle: { height: 14, marginBottom: 7, width: '58%' },
  skeletonTransactionSubtitle: { height: 10, width: '78%' },
  skeletonAmount: { alignItems: 'flex-end', marginLeft: 8 },
  skeletonAmountValue: { height: 13, width: 65 },
  skeletonAmountCurrency: { height: 9, marginTop: 5, width: 32 },
  item: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E8EAF1', borderRadius: 16, borderWidth: 1, flexDirection: 'row', minHeight: 78, paddingHorizontal: 13, paddingVertical: 12 },
  categoryIcon: { alignItems: 'center', borderRadius: 13, height: 42, justifyContent: 'center', marginRight: 11, width: 42 },
  itemInfo: { flex: 1, minWidth: 0 },
  itemTitle: { color: '#29304A', fontSize: 15, fontWeight: '700', marginBottom: 4 },
  note: { color: '#8A91A4', fontSize: 11, marginTop: 3 },
  amountBlock: { alignItems: 'flex-end', marginLeft: 8 },
  amount: { fontSize: 15, fontWeight: '800' },
  currencyCode: { color: '#9AA1B2', fontSize: 10, marginTop: 3 },
  emptyList: { flexGrow: 1 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 42 },
  emptyIcon: { alignItems: 'center', backgroundColor: '#E9EBFF', borderRadius: 20, height: 58, justifyContent: 'center', width: 58 },
  emptyTitle: { color: '#29304A', fontSize: 17, fontWeight: '800', marginTop: 15 },
  emptyText: { color: '#7C8496', fontSize: 13, lineHeight: 20, marginTop: 7, textAlign: 'center' },
  emptyAction: { backgroundColor: '#EEF0FF', borderRadius: 12, marginTop: 18, paddingHorizontal: 15, paddingVertical: 11 },
  emptyActionText: { color: '#5865D9', fontSize: 13, fontWeight: '800' },
  modalOverlay: { backgroundColor: 'rgba(24, 29, 49, 0.48)', flex: 1, justifyContent: 'center', padding: 24 },
  monthPickerCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 20 },
  pickerHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pickerTitle: { color: '#29304A', fontSize: 19, fontWeight: '800' },
  closeButton: { alignItems: 'center', backgroundColor: '#F1F2F7', borderRadius: 10, height: 34, justifyContent: 'center', width: 34 },
  yearSelector: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 22 },
  yearButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, height: 38, justifyContent: 'center', width: 38 },
  yearText: { color: '#20263B', fontSize: 22, fontWeight: '800' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', marginTop: 22 },
  monthOption: { alignItems: 'center', backgroundColor: '#F7F8FC', borderRadius: 12, height: 46, justifyContent: 'center', width: '29%' },
  monthOptionActive: { backgroundColor: '#5865D9' },
  monthOptionText: { color: '#697187', fontSize: 14, fontWeight: '700' },
  monthOptionTextActive: { color: '#FFFFFF' },
});