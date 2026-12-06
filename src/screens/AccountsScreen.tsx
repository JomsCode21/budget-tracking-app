import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { CURRENCIES, CurrencyInfo, convertToCurrency, formatMoney, getCurrencySymbol, loadCurrency } from '../lib/currency';
import { Account } from '../types';
import { CurrencySelector, useDisplayCurrency } from '../components/DisplayCurrency';
import AnimatedPressable from '../components/AnimatedPressable';

const TYPES = [
  { value: 'cash', label: 'Cash', icon: 'cash-outline' as const },
  { value: 'bank', label: 'Bank', icon: 'business-outline' as const },
  { value: 'ewallet', label: 'E-wallet', icon: 'phone-portrait-outline' as const },
];

export default function AccountsScreen() {
  const { currency: displayCurrency } = useDisplayCurrency();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [cur, setCur] = useState<CurrencyInfo>({ base: 'PHP', rates: {} });
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState('cash');
  const [currency, setCurrency] = useState('PHP');
  const [opening, setOpening] = useState('');

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('accounts').select('*').is('deleted_at', null).order('created_at'),
      supabase.from('account_balances').select('account_id, balance'),
      loadCurrency(),
    ]);
    const err = a.error || b.error;
    if (err) return Alert.alert('Load failed', err.message);
    const map: Record<string, number> = {};
    for (const row of b.data ?? []) map[row.account_id] = Number(row.balance);
    setAccounts(a.data as Account[]);
    setBalances(map);
    setCur(c);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const netWorth = accounts.reduce(
    (sum, a) => sum + convertToCurrency(
      balances[a.id] ?? Number(a.opening_balance),
      a.currency,
      displayCurrency,
      cur,
    ),
    0
  );

  function openNew() {
    setName('');
    setType('cash');
    setCurrency(cur.base);
    setOpening('');
    setShow(true);
  }

  async function create() {
    const ob = opening.trim() ? Number(opening.replace(',', '.')) : 0;
    if (!name.trim()) return Alert.alert('Enter a name');
    if (isNaN(ob)) return Alert.alert('Invalid opening balance');
    const { error } = await supabase
      .from('accounts')
      .insert({ name: name.trim(), type, currency, opening_balance: ob });
    if (error) return Alert.alert('Save failed', error.message);
    setShow(false);
    load();
  }

  async function confirmDelete(a: Account) {
    const { count, error } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', a.id)
      .is('deleted_at', null);
    if (error) return Alert.alert('Check failed', error.message);
    if ((count ?? 0) > 0) {
      return Alert.alert('Account has transactions', 'Delete its transactions first, then delete the account.');
    }
    Alert.alert('Delete account?', a.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const now = new Date().toISOString();
          const { error: e2 } = await supabase
            .from('accounts')
            .update({ deleted_at: now, updated_at: now })
            .eq('id', a.id);
          if (e2) return Alert.alert('Delete failed', e2.message);
          load();
        },
      },
    ]);
  }

  function accountIcon(value: string) {
    return TYPES.find((item) => item.value === value)?.icon ?? 'wallet-outline';
  }

  function accountType(value: string) {
    return TYPES.find((item) => item.value === value)?.label ?? value;
  }

  return (
    <SafeAreaView style={s.safeArea} edges={['top']}>
      <View style={s.box}>
        <View style={s.header}>
          <View>
            <Text style={s.kicker}>YOUR MONEY, ORGANIZED</Text>
            <Text style={s.title}>Accounts</Text>
          </View>
          <AnimatedPressable
            onPress={openNew}
            style={s.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Add account"
          >
            <Ionicons name="add" size={25} color="#FFFFFF" />
          </AnimatedPressable>
        </View>

        <View style={s.summaryCard}>
          <View style={s.summaryHeading}>
            <Text style={s.summaryLabel}>TOTAL BALANCE</Text>
            <CurrencySelector />
          </View>
          <Text style={s.netAmount}>{formatMoney(netWorth, displayCurrency)}</Text>
          <View style={s.summaryFooter}>
            <View style={s.accountCountIcon}>
              <Ionicons name="wallet-outline" size={15} color="#D9DEFF" />
            </View>
            <Text style={s.summaryCount}>
              {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
            </Text>
          </View>
        </View>

        <AnimatedPressable onPress={openNew} style={s.addButton} accessibilityRole="button">
          <Ionicons name="add-circle-outline" size={21} color="#FFFFFF" />
          <Text style={s.addButtonText}>Add an account</Text>
        </AnimatedPressable>

        <View style={s.listHeader}>
          <Text style={s.sectionTitle}>Your accounts</Text>
          {accounts.length > 0 ? (
            <Text style={s.count}>Tap the trash icon to delete</Text>
          ) : null}
        </View>

        <FlatList
          style={s.list}
          data={accounts}
          keyExtractor={(a) => a.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={accounts.length === 0 ? s.emptyList : s.listContent}
          ListEmptyComponent={
            <View style={s.emptyState}>
              <View style={s.emptyIcon}>
                <Ionicons name="wallet-outline" size={27} color="#5865D9" />
              </View>
              <Text style={s.emptyTitle}>Start with your first account</Text>
              <Text style={s.emptyText}>
                Add a cash, bank, or e-wallet account to see all your balances in one place.
              </Text>
              <Pressable onPress={openNew} style={s.emptyAction} accessibilityRole="button">
                <Text style={s.emptyActionText}>Add account</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View style={s.item}>
              <View style={s.itemIcon}>
                <Ionicons name={accountIcon(item.type)} size={20} color="#5865D9" />
              </View>
              <View style={s.itemInfo}>
                <Text style={s.itemTitle} numberOfLines={1}>{item.name}</Text>
                <Text style={s.itemMeta}>{accountType(item.type)} <Text style={s.metaDot}>·</Text> {item.currency}</Text>
              </View>
              <View style={s.amountBlock}>
                <Text style={s.amount} numberOfLines={1}>
                  {formatMoney(
                    convertToCurrency(
                      balances[item.id] ?? Number(item.opening_balance),
                      item.currency,
                      displayCurrency,
                      cur,
                    ),
                    displayCurrency,
                  )}
                </Text>
                <Text style={s.amountCaption}>Current balance</Text>
              </View>
              <Pressable
                onPress={() => confirmDelete(item)}
                style={s.deleteButton}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${item.name}`}
                hitSlop={6}
              >
                <Ionicons name="trash-outline" size={17} color="#A0A6B6" />
              </Pressable>
            </View>
          )}
        />
      </View>

      <Modal visible={show} animationType="slide" onRequestClose={() => setShow(false)}>
        <SafeAreaView style={s.modalSafeArea}>
          <ScrollView
            contentContainerStyle={s.modalContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={s.modalHeader}>
              <View>
                <Text style={s.kicker}>GETTING STARTED</Text>
                <Text style={s.modalTitle}>New account</Text>
              </View>
              <Pressable
                onPress={() => setShow(false)}
                style={s.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={20} color="#697187" />
              </Pressable>
            </View>
            <Text style={s.modalDescription}>Keep track of cash, bank, and e-wallet balances.</Text>

            <Text style={s.label}>Account name</Text>
            <TextInput
              style={s.input}
              placeholder="e.g. Wallet, BDO, GCash"
              placeholderTextColor="#A0A6B6"
              value={name}
              onChangeText={setName}
              returnKeyType="done"
              accessibilityLabel="Account name"
            />

            <Text style={s.label}>Account type</Text>
            <View style={s.typeOptions}>
              {TYPES.map((t) => {
                const active = type === t.value;
                return (
                  <Pressable
                    key={t.value}
                    onPress={() => setType(t.value)}
                    style={[s.typeOption, active && s.typeOptionActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Ionicons name={t.icon} size={19} color={active ? '#5865D9' : '#7C8496'} />
                    <Text style={[s.typeOptionText, active && s.typeOptionTextActive]}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.label}>Currency</Text>
            <View style={s.currencyOptions}>
              {CURRENCIES.map((code) => {
                const active = currency === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCurrency(code)}
                    style={[s.currencyOption, active && s.currencyOptionActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[s.currencyOptionText, active && s.currencyOptionTextActive]}>{code}</Text>
                    {active ? <Ionicons name="checkmark-circle" size={15} color="#5865D9" /> : null}
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.label}>Opening balance <Text style={s.optional}>· optional</Text></Text>
            <TextInput
              style={s.input}
              placeholder={`${getCurrencySymbol(currency)} 0.00`}
              placeholderTextColor="#A0A6B6"
              keyboardType="decimal-pad"
              value={opening}
              onChangeText={setOpening}
              accessibilityLabel="Opening balance"
            />
            <Text style={s.helperText}>You can add transactions to update this balance later.</Text>

            <AnimatedPressable onPress={create} style={s.saveButton} accessibilityRole="button">
              <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
              <Text style={s.saveButtonText}>Save account</Text>
            </AnimatedPressable>
            <Pressable onPress={() => setShow(false)} style={s.cancelButton} accessibilityRole="button">
              <Text style={s.cancelButtonText}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: { backgroundColor: '#F6F7FB', flex: 1 },
  box: { flex: 1, paddingHorizontal: 20 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 18, paddingTop: 16 },
  kicker: { color: '#5865D9', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  title: { color: '#20263B', fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  headerAction: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 15, height: 46, justifyContent: 'center', width: 46 },
  summaryCard: { backgroundColor: '#29304A', borderRadius: 22, padding: 18 },
  summaryHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  summaryLabel: { color: '#AEB6D4', fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  netAmount: { color: '#FFFFFF', fontSize: 32, fontWeight: '800', letterSpacing: -0.5, marginTop: 10 },
  summaryFooter: { alignItems: 'center', flexDirection: 'row', marginTop: 13 },
  accountCountIcon: { alignItems: 'center', backgroundColor: '#414A68', borderRadius: 9, height: 28, justifyContent: 'center', marginRight: 8, width: 28 },
  summaryCount: { color: '#C9CEE1', fontSize: 12, fontWeight: '600' },
  addButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 14, flexDirection: 'row', justifyContent: 'center', marginTop: 13, minHeight: 50 },
  addButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginLeft: 8 },
  listHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9, marginTop: 23 },
  sectionTitle: { color: '#29304A', fontSize: 18, fontWeight: '800' },
  count: { color: '#8A91A4', fontSize: 10 },
  list: { flex: 1 },
  listContent: { paddingBottom: 12 },
  item: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E8EAF1', borderRadius: 16, borderWidth: 1, flexDirection: 'row', marginBottom: 10, minHeight: 78, paddingHorizontal: 12, paddingVertical: 12 },
  itemIcon: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 13, height: 42, justifyContent: 'center', marginRight: 11, width: 42 },
  itemInfo: { flex: 1, minWidth: 0 },
  itemTitle: { color: '#29304A', fontSize: 15, fontWeight: '700', marginBottom: 4 },
  itemMeta: { color: '#8A91A4', fontSize: 11 },
  metaDot: { color: '#B0B5C2' },
  amountBlock: { alignItems: 'flex-end', marginLeft: 8, maxWidth: '36%' },
  amount: { color: '#29304A', fontSize: 14, fontWeight: '800' },
  amountCaption: { color: '#9AA1B2', fontSize: 10, marginTop: 4 },
  deleteButton: { alignItems: 'center', backgroundColor: '#F7F8FC', borderRadius: 10, height: 34, justifyContent: 'center', marginLeft: 10, width: 34 },
  emptyList: { flexGrow: 1 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 38 },
  emptyIcon: { alignItems: 'center', backgroundColor: '#E9EBFF', borderRadius: 20, height: 58, justifyContent: 'center', width: 58 },
  emptyTitle: { color: '#29304A', fontSize: 17, fontWeight: '800', marginTop: 15 },
  emptyText: { color: '#7C8496', fontSize: 13, lineHeight: 20, marginTop: 7, textAlign: 'center' },
  emptyAction: { backgroundColor: '#EEF0FF', borderRadius: 12, marginTop: 17, paddingHorizontal: 16, paddingVertical: 12 },
  emptyActionText: { color: '#5865D9', fontSize: 13, fontWeight: '800' },
  modalSafeArea: { backgroundColor: '#F6F7FB', flex: 1 },
  modalContent: { padding: 20, paddingBottom: 28 },
  modalHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  modalTitle: { color: '#20263B', fontSize: 27, fontWeight: '800', letterSpacing: -0.4 },
  closeButton: { alignItems: 'center', backgroundColor: '#F1F2F7', borderRadius: 11, height: 38, justifyContent: 'center', width: 38 },
  modalDescription: { color: '#7C8496', fontSize: 13, lineHeight: 19, marginBottom: 22, marginTop: 7 },
  label: { color: '#29304A', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 14 },
  input: { backgroundColor: '#FFFFFF', borderColor: '#E1E4EC', borderRadius: 12, borderWidth: 1, color: '#29304A', fontSize: 14, minHeight: 48, paddingHorizontal: 13 },
  typeOptions: { flexDirection: 'row', gap: 9 },
  typeOption: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E1E4EC', borderRadius: 13, borderWidth: 1, flex: 1, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 48 },
  typeOptionActive: { backgroundColor: '#EEF0FF', borderColor: '#5865D9' },
  typeOptionText: { color: '#697187', fontSize: 12, fontWeight: '700' },
  typeOptionTextActive: { color: '#5865D9' },
  currencyOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  currencyOption: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E1E4EC', borderRadius: 11, borderWidth: 1, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 39, minWidth: '22%', paddingHorizontal: 9 },
  currencyOptionActive: { backgroundColor: '#EEF0FF', borderColor: '#5865D9' },
  currencyOptionText: { color: '#697187', fontSize: 12, fontWeight: '700' },
  currencyOptionTextActive: { color: '#5865D9' },
  optional: { color: '#9AA1B2', fontSize: 12, fontWeight: '400' },
  helperText: { color: '#8A91A4', fontSize: 11, marginTop: 7 },
  saveButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 14, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 24, minHeight: 52 },
  saveButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  cancelButton: { alignItems: 'center', justifyContent: 'center', marginTop: 12, minHeight: 44 },
  cancelButtonText: { color: '#697187', fontSize: 14, fontWeight: '700' },
});
