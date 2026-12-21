import React, { useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
} from 'react-native';
import { AnimatedView, Pressable, SafeAreaView, ScrollView, Text, TextInput, View } from './ThemedNative';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { supabase } from '../lib/supabase';
import { todayLocal } from '../lib/dates';
import { getCurrencySymbol } from '../lib/currency';
import { Account, Category, Kind } from '../types';
import AnimatedPressable from './AnimatedPressable';
import { useThemeMode } from '../lib/Theme';

type Props = {
  visible: boolean;
  accounts: Account[];
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
};

function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  const { isDark } = useThemeMode();

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.chip, active && s.chipActive, pressed && s.pressed]}>
      {icon ? <Ionicons name={icon} size={16} color={active ? '#FFFFFF' : isDark ? '#B0B6C7' : '#697187'} /> : null}
      <Text style={active ? s.chipTextActive : s.chipText}>{label}</Text>
      {active ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
    </Pressable>
  );
}

export default function AddTransactionModal({ visible, accounts, categories, onClose, onSaved }: Props) {
  const { isDark } = useThemeMode();
  const [kind, setKind] = useState<Kind | 'transfer'>('expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(accounts[0]?.id ?? null);
  const [transferToAccountId, setTransferToAccountId] = useState<string | null>(
    accounts.find((account) => account.id !== accounts[0]?.id && account.currency === accounts[0]?.currency)?.id ?? null
  );
  const [date, setDate] = useState(todayLocal());
  const [busy, setBusy] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [balanceWarning, setBalanceWarning] = useState<{
    accountName: string;
    availableBalance: number;
    expenseAmount: number;
    currency: string;
    isTransfer: boolean;
  } | null>(null);
  const [sheetY] = useState(() => new Animated.Value(36));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    sheetY.setValue(36);
    backdropOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(sheetY, { damping: 19, stiffness: 220, toValue: 0, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { duration: 180, toValue: 1, useNativeDriver: true }),
    ]).start();
  }, [backdropOpacity, sheetY, visible]);

  const visibleCategories = kind === 'transfer' ? [] : categories.filter((c) => c.kind === kind);
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const transferAccounts = accounts.filter(
    (account) => account.id !== accountId && account.currency === selectedAccount?.currency
  );

  function selectSourceAccount(id: string) {
    setAccountId(id);
    const source = accounts.find((account) => account.id === id);
    const currentDestination = accounts.find((account) => account.id === transferToAccountId);
    const destination = accounts.find(
      (account) => account.id !== id && account.currency === source?.currency
    );
    if (!currentDestination || currentDestination.id === id || currentDestination.currency !== source?.currency) {
      setTransferToAccountId(destination?.id ?? null);
    }
  }

  function dateFromInput(value: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return new Date();
    const [, year, month, day] = match;
    const parsed = new Date(Number(year), Number(month) - 1, Number(day));
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  function formatDate(value: Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function onDateValueChange(_event: DateTimePickerChangeEvent, value: Date) {
    setDate(formatDate(value));
    if (Platform.OS !== 'ios') setShowDatePicker(false);
  }

  async function save() {
    const value = Number(amount.replace(',', '.'));
    if (!value || value <= 0) return Alert.alert('Invalid amount', 'Enter an amount greater than 0.');
    if (!accountId) return Alert.alert('Pick an account');
    if (kind === 'transfer' && !transferAccounts.some((account) => account.id === transferToAccountId)) {
      return Alert.alert('Pick a destination account', 'Transfers are currently available between accounts in the same currency.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Alert.alert('Invalid date', 'Use YYYY-MM-DD.');

    setBusy(true);
    if (kind === 'expense' || kind === 'transfer') {
      const { data: balanceRow, error: balanceError } = await supabase
        .from('account_balances')
        .select('balance')
        .eq('account_id', accountId)
        .maybeSingle();
      if (balanceError) {
        setBusy(false);
        return Alert.alert('Balance check failed', balanceError.message);
      }

      const availableBalance = Number(balanceRow?.balance ?? selectedAccount?.opening_balance ?? 0);
      if (value > availableBalance) {
        setBusy(false);
        setBalanceWarning({
          accountName: selectedAccount?.name ?? 'Selected account',
          availableBalance,
          expenseAmount: value,
          currency: selectedAccount?.currency ?? 'PHP',
          isTransfer: kind === 'transfer',
        });
        return;
      }
    }

    if (kind === 'transfer') {
      const { error } = await supabase.rpc('create_account_transfer', {
        p_from_account_id: accountId,
        p_to_account_id: transferToAccountId,
        p_amount: value,
        p_occurred_on: date,
        p_note: note.trim() || null,
      });
      setBusy(false);
      if (error) return Alert.alert('Transfer failed', error.message);
      onSaved();
      onClose();
      return;
    }

    const { error } = await supabase.from('transactions').insert({
      account_id: accountId,
      category_id: categoryId,
      kind,
      amount: value,
      note: note.trim() || null,
      occurred_on: date,
    });
    setBusy(false);
    if (error) return Alert.alert('Save failed', error.message);
    onSaved();
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <AnimatedView style={[s.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button"
            accessibilityLabel="Close add transaction form" />
        </AnimatedView>
        <AnimatedView style={[s.sheet, { transform: [{ translateY: sheetY }] }]}>
          <SafeAreaView edges={['bottom']}>
            <ScrollView contentContainerStyle={s.box} keyboardShouldPersistTaps="handled">
              <View style={s.handle} />
              <View style={s.header}>
                <View>
                  <Text style={s.eyebrow}>MONEY ACTIVITY</Text>
                  <Text style={s.title}>Add transaction</Text>
                </View>
                <AnimatedPressable onPress={onClose} style={s.closeButton} accessibilityRole="button" accessibilityLabel="Close">
                  <Ionicons name="close" size={21} color={isDark ? '#B0B6C7' : '#697187'} />
                </AnimatedPressable>
              </View>

              <View style={s.kindToggle}>
                <AnimatedPressable onPress={() => { setKind('expense'); setCategoryId(null); }}
                  style={[s.kindOption, kind === 'expense' && s.kindOptionExpense]}>
                  <Ionicons name="arrow-up-circle-outline" size={21} color={kind === 'expense' ? '#D45B55' : '#8A91A4'} />
                  <Text style={[s.kindText, kind === 'expense' && s.kindTextExpense]}>Expense</Text>
                </AnimatedPressable>
                <AnimatedPressable onPress={() => { setKind('income'); setCategoryId(null); }}
                  style={[s.kindOption, kind === 'income' && s.kindOptionIncome]}>
                  <Ionicons name="arrow-down-circle-outline" size={21} color={kind === 'income' ? '#16845A' : '#8A91A4'} />
                  <Text style={[s.kindText, kind === 'income' && s.kindTextIncome]}>Income</Text>
                </AnimatedPressable>
                <AnimatedPressable onPress={() => { setKind('transfer'); setCategoryId(null); }}
                  style={[s.kindOption, kind === 'transfer' && s.kindOptionTransfer]}>
                  <Ionicons name="swap-horizontal-outline" size={21} color={kind === 'transfer' ? '#5865D9' : '#8A91A4'} />
                  <Text style={[s.kindText, kind === 'transfer' && s.kindTextTransfer]}>Transfer</Text>
                </AnimatedPressable>
              </View>

              <Text style={s.label}>Amount</Text>
              <View style={s.amountShell}>
                <Text style={s.amountCurrency}>
                  {getCurrencySymbol(selectedAccount?.currency ?? 'PHP')}
                  {' '}{selectedAccount?.currency ?? 'PHP'}
                </Text>
                <TextInput
                  style={s.amountInput}
                  placeholder="0.00"
                  placeholderTextColor="#AEB6C5"
                  keyboardType="decimal-pad"
                  value={amount}
                  onChangeText={setAmount}
                  autoFocus
                  accessibilityLabel="Transaction amount"
                />
              </View>

              {kind !== 'transfer' ? (
                <>
                  <Text style={s.label}>Category</Text>
                  <View style={s.wrap}>
                    {visibleCategories.map((c) => (
                      <Chip key={c.id} label={c.name} active={categoryId === c.id}
                        icon="pricetag-outline" onPress={() => setCategoryId(c.id)} />
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={s.label}>{kind === 'transfer' ? 'From account' : 'Account'}</Text>
              <View style={s.wrap}>
                {accounts.map((a) => (
                  <Chip key={a.id} label={`${a.name} · ${a.currency}`} active={accountId === a.id}
                    icon="wallet-outline" onPress={() => selectSourceAccount(a.id)} />
                ))}
              </View>
              {kind === 'transfer' ? (
                <>
                  <Text style={s.label}>To account</Text>
                  <View style={s.wrap}>
                    {transferAccounts.map((account) => (
                      <Chip key={account.id} label={`${account.name} · ${account.currency}`}
                        active={transferToAccountId === account.id} icon="wallet-outline"
                        onPress={() => setTransferToAccountId(account.id)} />
                    ))}
                  </View>
                  {transferAccounts.length === 0 ? (
                    <Text style={s.transferHint}>Add another {selectedAccount?.currency ?? ''} account to transfer money.</Text>
                  ) : null}
                </>
              ) : null}

              <Text style={s.label}>Date</Text>
              <View style={s.inputShell}>
                <Ionicons name="calendar-outline" size={18} color={isDark ? '#AAB0C0' : '#7C8496'} style={s.inputIcon} />
                <TextInput style={s.input} value={date} onChangeText={setDate} autoCapitalize="none"
                  keyboardType="numbers-and-punctuation" placeholder="YYYY-MM-DD" placeholderTextColor="#AEB6C5"
                  accessibilityLabel="Transaction date" />
                <AnimatedPressable onPress={() => setShowDatePicker(true)} style={s.calendarButton}
                  accessibilityRole="button" accessibilityLabel="Open calendar">
                  <Ionicons name="calendar" size={19} color="#5865D9" />
                </AnimatedPressable>
              </View>
              {showDatePicker ? (
                <View style={s.datePickerContainer}>
                  <DateTimePicker
                    value={dateFromInput(date)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    themeVariant={isDark ? 'dark' : 'light'}
                    onValueChange={onDateValueChange}
                    onDismiss={() => setShowDatePicker(false)}
                  />
                  {Platform.OS === 'ios' ? (
                    <AnimatedPressable onPress={() => setShowDatePicker(false)} style={s.dateDoneButton}
                      accessibilityRole="button" accessibilityLabel="Done choosing date">
                      <Text style={s.dateDoneText}>Done</Text>
                    </AnimatedPressable>
                  ) : null}
                </View>
              ) : null}

              <Text style={s.label}>Note <Text style={s.optional}>(optional)</Text></Text>
              <View style={s.inputShell}>
                <Ionicons name="document-text-outline" size={18} color={isDark ? '#AAB0C0' : '#7C8496'} style={s.inputIcon} />
                <TextInput style={s.input} placeholder="What was this for?" placeholderTextColor="#AEB6C5"
                  value={note} onChangeText={setNote} accessibilityLabel="Transaction note" />
              </View>

              <AnimatedPressable onPress={save} disabled={busy}
                style={[s.saveButton, busy && s.disabledButton]}
                accessibilityRole="button">
                <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                <Text style={s.saveButtonText}>{busy ? 'Saving...' : kind === 'transfer' ? 'Save transfer' : 'Save transaction'}</Text>
              </AnimatedPressable>
              <AnimatedPressable onPress={onClose} disabled={busy} style={s.cancelButton} accessibilityRole="button">
                <Text style={s.cancelText}>Cancel</Text>
              </AnimatedPressable>
            </ScrollView>
          </SafeAreaView>
        </AnimatedView>
        {balanceWarning ? (
          <View style={s.warningOverlay} accessibilityViewIsModal>
            <View style={s.warningCard}>
              <View style={s.warningIcon}>
                <Ionicons name="wallet-outline" size={27} color="#D45B55" />
              </View>
              <Text style={s.warningEyebrow}>TRANSACTION NOT SAVED</Text>
              <Text style={s.warningTitle}>Insufficient balance</Text>
              <Text style={s.warningMessage}>
                {balanceWarning.isTransfer ? 'This transfer is' : 'This expense is'} more than the available balance in {balanceWarning.accountName}.
              </Text>
              <View style={s.warningDetails}>
                <View style={s.warningDetailRow}>
                  <Text style={s.warningDetailLabel}>{balanceWarning.isTransfer ? 'Transfer amount' : 'Expense amount'}</Text>
                  <Text style={s.warningExpenseAmount}>
                    {getCurrencySymbol(balanceWarning.currency)}{balanceWarning.expenseAmount.toFixed(2)}
                  </Text>
                </View>
                <View style={s.warningDetailDivider} />
                <View style={s.warningDetailRow}>
                  <Text style={s.warningDetailLabel}>Available balance</Text>
                  <Text style={s.warningBalanceAmount}>
                    {getCurrencySymbol(balanceWarning.currency)}{balanceWarning.availableBalance.toFixed(2)}
                  </Text>
                </View>
              </View>
              <AnimatedPressable
                onPress={() => setBalanceWarning(null)}
                style={s.warningButton}
                accessibilityRole="button"
                accessibilityLabel={`Review ${balanceWarning.isTransfer ? 'transfer' : 'expense'} amount`}
              >
                <Text style={s.warningButtonText}>Review amount</Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(24, 29, 49, 0.48)', flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '94%' },
  warningOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', backgroundColor: 'rgba(24, 29, 49, 0.58)', justifyContent: 'center', padding: 24, zIndex: 2 },
  warningCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 24, maxWidth: 420, padding: 22, width: '100%' },
  warningIcon: { alignItems: 'center', backgroundColor: '#FDE5E2', borderRadius: 19, height: 62, justifyContent: 'center', width: 62 },
  warningEyebrow: { color: '#D45B55', fontSize: 10, fontWeight: '800', letterSpacing: 1.1, marginTop: 16 },
  warningTitle: { color: '#20263B', fontSize: 22, fontWeight: '800', marginTop: 6, textAlign: 'center' },
  warningMessage: { color: '#7C8496', fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' },
  warningDetails: { alignSelf: 'stretch', backgroundColor: '#F8F9FC', borderColor: '#E4E7EF', borderRadius: 15, borderWidth: 1, marginTop: 18, paddingHorizontal: 14 },
  warningDetailRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  warningDetailLabel: { color: '#697187', fontSize: 13, fontWeight: '600' },
  warningExpenseAmount: { color: '#D45B55', fontSize: 14, fontWeight: '800' },
  warningBalanceAmount: { color: '#29304A', fontSize: 14, fontWeight: '800' },
  warningDetailDivider: { backgroundColor: '#E4E7EF', height: 1 },
  warningButton: { alignItems: 'center', backgroundColor: '#D45B55', borderRadius: 14, justifyContent: 'center', marginTop: 18, minHeight: 52, paddingHorizontal: 24, width: '100%' },
  warningButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  box: { padding: 22, paddingBottom: 12 },
  handle: { alignSelf: 'center', backgroundColor: '#DDE1EC', borderRadius: 3, height: 5, marginBottom: 18, width: 42 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  eyebrow: { color: '#5865D9', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  title: { color: '#20263B', fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
  closeButton: { alignItems: 'center', backgroundColor: '#F1F2F7', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 },
  kindToggle: { borderRadius: 15, flexDirection: 'row', gap: 6, marginBottom: 20 },
  kindOption: { alignItems: 'center', backgroundColor: '#F3F4F8', borderColor: '#E4E7EF', borderRadius: 14, borderWidth: 1, flex: 1, flexDirection: 'row', justifyContent: 'center', minHeight: 54, paddingHorizontal: 4 },
  kindOptionExpense: { backgroundColor: '#FDE5E2' },
  kindOptionIncome: { backgroundColor: '#DDF5EA' },
  kindOptionTransfer: { backgroundColor: '#E9EBFF' },
  kindText: { color: '#697187', fontSize: 12, fontWeight: '800', marginLeft: 4 },
  kindTextExpense: { color: '#D45B55' },
  kindTextIncome: { color: '#16845A' },
  kindTextTransfer: { color: '#5865D9' },
  label: { color: '#343B53', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  optional: { color: '#A0A6B6', fontWeight: '500' },
  amountShell: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#DCE0EB', borderRadius: 15, borderWidth: 1, flexDirection: 'row', marginBottom: 16, minHeight: 68, paddingHorizontal: 16 },
  amountCurrency: { color: '#5865D9', fontSize: 14, fontWeight: '800', marginRight: 10 },
  amountInput: { color: '#20263B', flex: 1, fontSize: 29, fontWeight: '800', paddingVertical: 8 },
  inputShell: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#E4E7EF', borderRadius: 13, borderWidth: 1, flexDirection: 'row', marginBottom: 14, minHeight: 52 },
  inputIcon: { marginLeft: 15 },
  input: { color: '#252B40', flex: 1, fontSize: 15, minHeight: 50, paddingHorizontal: 12 },
  calendarButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, height: 38, justifyContent: 'center', marginRight: 7, width: 38 },
  datePickerContainer: { backgroundColor: '#F8F9FC', borderColor: '#E4E7EF', borderRadius: 13, borderWidth: 1, marginBottom: 14, overflow: 'hidden' },
  dateDoneButton: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 10, margin: 10, minHeight: 42, justifyContent: 'center' },
  dateDoneText: { color: '#5865D9', fontSize: 14, fontWeight: '800' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 13 },
  transferHint: { color: '#8A91A4', fontSize: 12, marginBottom: 13, marginTop: -7 },
  chip: { alignItems: 'center', backgroundColor: '#F8F9FC', borderColor: '#E1E4ED', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
  chipActive: { backgroundColor: '#5865D9', borderColor: '#5865D9' },
  chipText: { color: '#697187', fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  saveButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 14, flexDirection: 'row', justifyContent: 'center', marginTop: 7, minHeight: 53 },
  saveButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginLeft: 8 },
  cancelButton: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: '#697187', fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.78 },
  disabledButton: { opacity: 0.65 },
});