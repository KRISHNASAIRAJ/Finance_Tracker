/**
 * LentBorrowedScreen — money lent and borrowed (receivables, expected
 * income) with add/edit and mark-as-paid actions.
 *
 * Restyled to the Meridian v2 reference: a lent/borrowed segmented control,
 * a "money to receive" card with a per-person share bar, person rows and
 * the optional-income panel. Every action (add, edit, receive, group
 * receive, receive log, share, delete) still works.
 */
import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  Alert,
  Share,
  TouchableOpacity,
} from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import {
  Card,
  EmptyState,
  Fab,
  Label,
  PressScale,
  Rise,
  Screen,
  SegmentedControl,
  StackedShareBar,
} from '../../../shared/components/meridian';
import { useFinanceStore, Receivable, ExpectedIncome, personAdvanceCreditPaise, receivablePersonKey, applyPercentDiscountPaise, buildLentGroupShareMessage, groupCashbackPaise } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';

const toPaise = (rupees: number) => Math.round(rupees * 100);

export default function LentBorrowedScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<FinanceStackParamList, 'LentBorrowed'>>();
  const { receivables, addReceivable, editReceivable, markReceivablePayment, deleteReceivable, receiveForPerson, expectedIncomes, addExpectedIncome, editExpectedIncome, deleteExpectedIncome, receiveLog } = useFinanceStore();
  const ignoreSmsEntry = useFinanceStore((s) => s.ignoreSmsEntry);
  const { user } = useAuth();
  /** Captured message to dismiss once the prefilled entry is saved. */
  const prefillSmsId = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<'lent' | 'borrowed'>('lent');
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Receivable | null>(null);

  // Form fields
  const [personName, setPersonName] = useState('');
  const [amount, setAmount] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  // Cashback deducted via −% actions (paise on save). Informational only:
  // not part of the amount/total and never written to the receive log.
  const [cashbackAmount, setCashbackAmount] = useState('');
  const [customPercent, setCustomPercent] = useState('');
  const [customPercentVisible, setCustomPercentVisible] = useState(false);
  const [notes, setNotes] = useState('');
  const [entryType, setEntryType] = useState<'lent' | 'borrowed'>('lent');
  
  // Date Picker States
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  // Payment Modal
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [paymentItem, setPaymentItem] = useState<Receivable | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  // Group Receive flow — applies an amount across a person's outstanding
  // entries oldest-first (full entries removed, partial one reduced), plus a
  // receive log hidden behind a "Log" option.
  const [receiveGroup, setReceiveGroup] = useState<{ personName: string; type: 'lent' | 'borrowed'; items: Receivable[] } | null>(null);
  const [receiveAmount, setReceiveAmount] = useState('');
  const [receiveLogVisible, setReceiveLogVisible] = useState(false);
  // The receive log is scoped to the person it was opened from (their
  // amounts only); "All people" in the log turns the scope off. Entries
  // themselves are never deleted — scoping is view-only.
  const [logPerson, setLogPerson] = useState<{ personName: string; type: 'lent' | 'borrowed' } | null>(null);
  const [logShowAll, setLogShowAll] = useState(false);
  const openReceiveLog = (scope: { personName: string; type: 'lent' | 'borrowed' }) => {
    setLogPerson(scope);
    setLogShowAll(false);
    setReceiveLogVisible(true);
  };
  const [incomeModalVisible, setIncomeModalVisible] = useState(false);
  const [incomeEditItem, setIncomeEditItem] = useState<ExpectedIncome | null>(null);
  const [incomeName, setIncomeName] = useState('');
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeNotes, setIncomeNotes] = useState('');
  const [incomeDate, setIncomeDate] = useState(new Date());
  const [incomeDatePickerVisible, setIncomeDatePickerVisible] = useState(false);

  // Arriving from a captured bank message with "New person": open the add
  // form with the amount and merchant filled; the person name stays empty.
  useEffect(() => {
    const p = route.params;
    if (!p || (p.prefillAmountPaise == null && !p.prefillNote && !p.smsEntryId)) return;
    prefillSmsId.current = p.smsEntryId ?? null;
    setSelectedItem(null);
    setPersonName('');
    setAmount(p.prefillAmountPaise != null ? String(p.prefillAmountPaise / 100) : '');
    setQuickAmount('');
    setCashbackAmount('');
    setCustomPercent('');
    setCustomPercentVisible(false);
    setNotes(p.prefillNote ?? '');
    setSelectedDate(new Date());
    setEntryType('lent');
    setActiveTab('lent');
    setModalVisible(true);
    // Consume the params so returning to this screen doesn't reopen the form.
    (navigation as any).setParams({
      prefillAmountPaise: undefined,
      prefillNote: undefined,
      smsEntryId: undefined,
    });
  }, [route.params, navigation]);

  /** Closing without saving leaves the captured message in the review queue. */
  const closeAddModal = () => {
    prefillSmsId.current = null;
    setModalVisible(false);
  };

  const filteredItems = receivables.filter((r) => r.type === activeTab);
  const totalLent = receivables
    .filter((r) => r.type === 'lent')
    .reduce((sum, r) => sum + (r.amount - (r.paidAmount || 0)), 0);
  const totalBorrowed = receivables
    .filter((r) => r.type === 'borrowed')
    .reduce((sum, r) => sum + (r.amount - (r.paidAmount || 0)), 0);

  const groupedItems = useMemo(() => {
    const groups: Record<string, { personName: string; type: string; total: number; latestDue: Date; items: typeof filteredItems }> = {};
    for (const item of filteredItems) {
      const key = `${item.personName}__${item.type}`;
      if (!groups[key]) {
        groups[key] = { personName: item.personName, type: item.type, total: 0, latestDue: new Date(item.dueDate), items: [] };
      }
      groups[key].total += (item.amount - (item.paidAmount || 0));
      const d = new Date(item.dueDate);
      if (d < groups[key].latestDue) groups[key].latestDue = d;
      groups[key].items.push(item);
    }
    // The due date comes from genuinely outstanding entries only — a credit
    // row's receive date must not masquerade as a due date.
    return Object.values(groups)
      .map((g) => {
        const positive = g.items.filter((i) => i.amount - (i.paidAmount || 0) > 0);
        const latestDue = positive.length
          ? new Date(Math.min(...positive.map((i) => new Date(i.dueDate).getTime())))
          : g.latestDue;
        // Nearest due date first inside each person, so the next thing to
        // settle is always the top row of their expanded list.
        const items = [...g.items].sort(
          (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
        );
        return { ...g, items, latestDue };
      })
      .sort((a, b) => a.latestDue.getTime() - b.latestDue.getTime());
  }, [filteredItems]);

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN', {
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    })}`;
  };

  // Net totals can go negative when an excess receive is held as advance
  // credit; render that as "-₹500" instead of "+₹-500".
  const formatNet = (paise: number) =>
    paise < 0 ? `-${formatCurrency(-paise)}` : formatCurrency(paise);

  const activeTotal = activeTab === 'lent' ? totalLent : totalBorrowed;

  // Advance credit available for the entry being added (same person + type):
  // shown in the add modal and consumed automatically on save.
  const formCredit =
    !selectedItem && personName.trim()
      ? personAdvanceCreditPaise(receivables, personName, entryType)
      : 0;
  const formCreditAppliedPreview = Math.min(
    formCredit,
    Math.max(0, Math.round((parseFloat(amount) || 0) * 100)),
  );

  // Live excess warnings in the receive modals: anything typed beyond the
  // outstanding becomes advance credit (negative balance), never dropped.
  const paymentTypedPaise = Math.round((parseFloat(paymentAmount) || 0) * 100);
  const paymentRemaining = paymentItem
    ? Math.max(0, paymentItem.amount - (paymentItem.paidAmount || 0))
    : 0;
  const paymentExcess =
    paymentItem && paymentTypedPaise > paymentRemaining
      ? paymentTypedPaise - paymentRemaining
      : 0;
  const receiveTypedPaise = Math.round((parseFloat(receiveAmount) || 0) * 100);
  const receivePositiveOutstanding = receiveGroup
    ? receiveGroup.items.reduce(
        (s, i) => s + Math.max(0, i.amount - (i.paidAmount || 0)),
        0,
      )
    : 0;
  const receiveExcess =
    receiveGroup && receiveTypedPaise > receivePositiveOutstanding
      ? receiveTypedPaise - receivePositiveOutstanding
      : 0;

  const outstandingOf = (item: Receivable) => item.amount - (item.paidAmount || 0);

  const amountPaiseNow = () => {
    const current = parseFloat(amount || '0');
    return isNaN(current) ? 0 : Math.round(current * 100);
  };

  const quickPaiseNow = () => {
    const typed = parseFloat(quickAmount);
    return isNaN(typed) || typed <= 0 ? 0 : Math.round(typed * 100);
  };

  const addCashbackPaise = (deductedPaise: number) => {
    if (deductedPaise <= 0) return;
    const current = parseFloat(cashbackAmount || '0');
    const currentPaise = isNaN(current) ? 0 : Math.round(current * 100);
    setCashbackAmount(((currentPaise + deductedPaise) / 100).toString());
  };

  // + / − : apply the quick amount to the entry amount.
  const applyPlusMinus = (sign: 1 | -1) => {
    const quickPaise = quickPaiseNow();
    if (quickPaise <= 0) {
      Alert.alert('Enter the quick amount first');
      return;
    }
    const base = amountPaiseNow();
    const result = sign > 0 ? base + quickPaise : Math.max(0, base - quickPaise);
    setAmount((result / 100).toString());
    setQuickAmount('');
  };

  // −% : deduct a percentage and record the exact deducted paise as
  // cashback. Acts on the quick amount when one is typed (add it back
  // discounted), otherwise on the amount itself.
  const applyPercent = (pct: number) => {
    const base = amountPaiseNow();
    const quickPaise = quickPaiseNow();
    if (quickPaise > 0) {
      const discounted = applyPercentDiscountPaise(quickPaise, pct);
      setAmount(((base + discounted.amountPaise) / 100).toString());
      addCashbackPaise(discounted.deductedPaise);
      setQuickAmount('');
      return;
    }
    if (base <= 0) {
      Alert.alert('Enter the amount first');
      return;
    }
    const discounted = applyPercentDiscountPaise(base, pct);
    setAmount((discounted.amountPaise / 100).toString());
    addCashbackPaise(discounted.deductedPaise);
  };

  const applyCustomPercent = () => {
    const pct = parseFloat(customPercent);
    if (isNaN(pct) || pct <= 0 || pct > 100) {
      Alert.alert('Enter a percentage between 1 and 100');
      return;
    }
    applyPercent(pct);
    setCustomPercent('');
    setCustomPercentVisible(false);
  };

  // One calculator strip for both add and edit: + / − apply the quick
  // amount, −5% deducts 5% as cashback, % opens the custom-percentage row.
  const calcRow = (
    <View style={styles.calcRow}>
      <TouchableOpacity
        style={styles.calcBtn}
        onPress={() => applyPlusMinus(1)}
        accessibilityLabel="Add quick amount"
        accessibilityRole="button"
      >
        <Ionicons name="add" size={20} color={mc.mint} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.calcBtn}
        onPress={() => applyPlusMinus(-1)}
        accessibilityLabel="Subtract quick amount"
        accessibilityRole="button"
      >
        <Ionicons name="remove" size={20} color={mc.redSoft} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.calcBtn}
        onPress={() => applyPercent(5)}
        accessibilityLabel="Deduct 5 percent as cashback"
        accessibilityRole="button"
      >
        <Text style={[styles.calcBtnText, { color: mc.amber }]}>−5%</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.calcBtn, customPercentVisible && styles.calcBtnActive]}
        onPress={() => setCustomPercentVisible((v) => !v)}
        accessibilityLabel="Custom percentage"
        accessibilityRole="button"
        accessibilityState={{ selected: customPercentVisible }}
      >
        <Text style={[styles.calcBtnText, { color: mc.amber }]}>%</Text>
      </TouchableOpacity>
    </View>
  );

  const copyGroupDetails = async (group: { personName: string; items: Receivable[] }) => {
    // Shared builder: lines + (when deducted) a CASHBACK line marked
    // "NOT INCLUDED IN TOTAL" + the TOTAL last.
    const text = buildLentGroupShareMessage(group.items);
    // Native share sheet (WhatsApp, Instagram, Telegram, ...) with a
    // clipboard fallback only when sharing genuinely fails — dismissing
    // the sheet must NOT copy.
    try {
      await Share.share({ message: text, title: `Lent details — ${group.personName}` });
    } catch (e: any) {
      if (e?.code === 'cancel' || String(e?.message || '').toLowerCase().includes('cancel')) return;
      await Clipboard.setStringAsync(text);
      Alert.alert('Copied', `Lent details for ${group.personName} copied to clipboard.`);
    }
  };

  const openAddModal = () => {
    setSelectedItem(null);
    setPersonName('');
    setAmount('');
    setQuickAmount('');
    setCashbackAmount('');
    setCustomPercent('');
    setCustomPercentVisible(false);
    setNotes('');
    setSelectedDate(new Date());
    setEntryType(activeTab);
    setModalVisible(true);
  };

  const openEditModal = (item: Receivable) => {
    setSelectedItem(item);
    setPersonName(item.personName);
    setAmount((item.amount / 100).toString());
    setQuickAmount('');
    setCashbackAmount(item.cashback ? (item.cashback / 100).toString() : '');
    setCustomPercent('');
    setCustomPercentVisible(false);
    setNotes(item.note || '');
    setEntryType(item.type);
    
    const parsedDate = new Date(item.dueDate);
    setSelectedDate(parsedDate);
    
    setModalVisible(true);
  };

  const handleSave = () => {
    const rawAmount = parseFloat(amount);
    if (!personName.trim()) {
      alert('Please enter a person name');
      return;
    }
    if (isNaN(rawAmount) || rawAmount <= 0) {
      alert('Please enter a valid amount');
      return;
    }
    if (!notes.trim()) {
      alert('Please enter a transaction name (e.g. Dinner split)');
      return;
    }

    const paiseAmount = toPaise(rawAmount);
    const cashbackPaise = Math.max(
      0,
      Math.round((parseFloat(cashbackAmount) || 0) * 100),
    );

    if (selectedItem) {
      editReceivable(selectedItem.id, {
        personName: personName.trim(),
        amount: paiseAmount,
        cashback: cashbackPaise,
        note: notes.trim(),
        dueDate: selectedDate.toISOString(),
        type: entryType,
      }, user?.id);
    } else {
      const result = addReceivable({
        personName: personName.trim(),
        amount: paiseAmount,
        cashback: cashbackPaise,
        paidAmount: 0,
        note: notes.trim(),
        dueDate: selectedDate.toISOString(),
        type: entryType,
      }, user?.id);
      // The captured message that prefilled this form is handled now.
      if (prefillSmsId.current) {
        ignoreSmsEntry(prefillSmsId.current);
        prefillSmsId.current = null;
      }
      setModalVisible(false);
      if (result.appliedCredit > 0) {
        Alert.alert(
          'Adjusted against advance credit',
          `${formatCurrency(result.appliedCredit)} of this entry was adjusted from the advance credit held for ${personName.trim()}. ` +
            (result.remainingCredit > 0
              ? `Remaining credit: ${formatCurrency(result.remainingCredit)}.`
              : 'The credit is now fully used.'),
        );
      }
      return;
    }

    setModalVisible(false);
  };

  const handleDelete = () => {
    if (selectedItem) {
      deleteReceivable(selectedItem.id, user?.id);
      setModalVisible(false);
    }
  };

  const handleMarkPayment = () => {
    if (!paymentItem) return;
    const rawAmount = parseFloat(paymentAmount);
    if (isNaN(rawAmount) || rawAmount <= 0) {
      alert('Please enter a valid payment amount');
      return;
    }
    const paiseAmount = toPaise(rawAmount);
    const remaining = Math.max(
      0,
      paymentItem.amount - (paymentItem.paidAmount || 0),
    );
    const doMark = () => {
      markReceivablePayment(paymentItem.id, paiseAmount, user?.id);
      setPaymentModalVisible(false);
    };
    if (paiseAmount > remaining) {
      // Excess is kept as advance credit (negative balance) for this person,
      // not dropped — the next expense added for them adjusts against it.
      Alert.alert(
        'Excess amount received',
        `${formatCurrency(paiseAmount - remaining)} is more than the ${formatCurrency(remaining)} outstanding. ` +
          `It will be kept as advance credit (a negative balance) for ${paymentItem.personName} and automatically adjusted when you add the next ${paymentItem.type} expense for them.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Keep as credit', onPress: doMark },
        ],
      );
      return;
    }
    doMark();
  };

  const openPaymentModal = (item: Receivable) => {
    setPaymentItem(item);
    setPaymentAmount('');
    setPaymentModalVisible(true);
  };

  const openReceiveGroupModal = (group: { personName: string; type: 'lent' | 'borrowed'; items: Receivable[] }) => {
    setReceiveGroup(group);
    setReceiveAmount('');
  };

  const handleGroupReceive = () => {
    if (!receiveGroup) return;
    const raw = parseFloat(receiveAmount);
    if (isNaN(raw) || raw <= 0) {
      alert('Please enter a valid amount');
      return;
    }
    const requested = Math.round(raw * 100);
    const personName = receiveGroup.personName;
    const type = receiveGroup.type;
    // Store action applies the amount oldest-first and keeps any excess as
    // advance credit (negative balance) — never dropped.
    const result = receiveForPerson(personName, type, requested, user?.id);
    setReceiveAmount('');
    setReceiveGroup(null);
    if (result.creditPaise > 0) {
      Alert.alert(
        'Advance credit saved',
        `${formatCurrency(result.creditPaise)} received extra from ${personName} has been stored as a negative balance. ` +
          `It will automatically adjust the next ${type} expense you add for ${personName}. ` +
          `Total credit held: ${formatCurrency(result.remainingCredit)}.`,
      );
    }
  };

  const expectedTotal = expectedIncomes.reduce((sum, ei) => sum + ei.amount, 0);

  // Entries shown in the receive log: just this person's (same type) unless
  // the All-people toggle is on.
  const visibleReceiveLog =
    !logPerson || logShowAll
      ? receiveLog
      : receiveLog.filter(
          (e) =>
            e.type === logPerson.type &&
            receivablePersonKey(e.personName) === receivablePersonKey(logPerson.personName),
        );

  const openAddIncome = () => {
    setIncomeEditItem(null);
    setIncomeName('');
    setIncomeAmount('');
    setIncomeNotes('');
    setIncomeDate(new Date());
    setIncomeModalVisible(true);
  };

  const openEditIncome = (item: ExpectedIncome) => {
    setIncomeEditItem(item);
    setIncomeName(item.name);
    setIncomeAmount((item.amount / 100).toString());
    setIncomeNotes(item.notes || '');
    setIncomeDate(new Date(item.date));
    setIncomeModalVisible(true);
  };

  const handleIncomeSave = () => {
    const rawAmount = parseFloat(incomeAmount);
    if (!incomeName.trim()) { alert('Enter a name'); return; }
    if (isNaN(rawAmount) || rawAmount <= 0) { alert('Enter valid amount'); return; }
    const paiseAmount = toPaise(rawAmount);

    if (incomeEditItem) {
      editExpectedIncome(incomeEditItem.id, {
        name: incomeName.trim(),
        amount: paiseAmount,
        notes: incomeNotes.trim(),
        date: incomeDate.toISOString(),
      }, user?.id);
    } else {
      addExpectedIncome({
        name: incomeName.trim(),
        amount: paiseAmount,
        notes: incomeNotes.trim(),
        date: incomeDate.toISOString(),
      }, user?.id);
    }
    setIncomeModalVisible(false);
  };

  const handleIncomeDelete = () => {
    if (incomeEditItem) {
      deleteExpectedIncome(incomeEditItem.id, user?.id);
      setIncomeModalVisible(false);
    }
  };

  return (
    <Screen bottomInset={40}>
      {/* Header */}
      <Rise index={0}>
        <View style={styles.appBar}>
          <PressScale onPress={() => navigation.goBack()} scale={0.9} style={styles.iconButton} accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={19} color={mc.text} />
          </PressScale>
          <Text style={styles.logoText}>Lent and borrow</Text>
          <Fab onPress={openAddModal} icon="add" size={38} accessibilityLabel="Add entry" />
        </View>
      </Rise>

      {/* Lent / Borrowed */}
      <Rise index={1}>
        <SegmentedControl
          options={[
            { key: 'lent', label: `Lent ${formatNet(totalLent)}` },
            { key: 'borrowed', label: `Borrowed ${formatNet(totalBorrowed)}` },
          ]}
          value={activeTab}
          onChange={(k) => setActiveTab(k as 'lent' | 'borrowed')}
        />
      </Rise>

      {/* Money to receive / pay */}
      <Rise index={2}>
        <Card>
          <Label>
            {activeTotal < 0
              ? 'ADVANCE CREDIT (NEGATIVE BALANCE)'
              : activeTab === 'lent'
                ? 'MONEY TO RECEIVE'
                : 'MONEY TO PAY'}
          </Label>
          <Text style={[styles.moneyValue, { color: activeTab === 'lent' ? mc.mint : mc.redSoft }]}>
            {activeTotal < 0
              ? formatCurrency(-activeTotal)
              : `${activeTab === 'lent' ? '+' : '-'}${formatCurrency(activeTotal)}`}
          </Text>
          {activeTotal < 0 ? (
            <Text style={styles.sectionSub}>
              Received extra is held here and will automatically adjust the
              next expense you add for the same person.
            </Text>
          ) : activeTotal > 0 ? (
            <>
              <StackedShareBar
                segments={groupedItems
                  .filter((g) => g.total > 0)
                  .map((g, i) => ({
                    key: `${g.personName}-${i}`,
                    value: g.total,
                    color: [mc.red, mc.amber, mc.sky, mc.violet, mc.mint][i % 5],
                    minWidth: 6,
                  }))}
                height={12}
                style={styles.shareBar}
              />
              <View style={styles.legendRow}>
                {groupedItems
                  .filter((g) => g.total > 0)
                  .slice(0, 4)
                  .map((g, i) => (
                  <View key={`${g.personName}-${i}`} style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        { backgroundColor: [mc.red, mc.amber, mc.sky, mc.violet, mc.mint][i % 5] },
                      ]}
                    />
                    <Text style={styles.legendLabel} numberOfLines={1}>
                      {g.personName}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Text style={styles.sectionSub}>
              {activeTab === 'lent'
                ? 'Nothing outstanding right now.'
                : 'You do not owe anyone anything right now.'}
            </Text>
          )}
        </Card>
      </Rise>

      {/* Ledger */}
      <Rise index={3}>
        <View style={styles.listCard}>
          {groupedItems.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="No records logged"
              subtitle={activeTab === 'lent' ? 'Money you lend shows up here.' : 'Money you borrow shows up here.'}
            />
          ) : (
            groupedItems.map((group, idx) => {
              const groupKey = `${group.personName}__${group.type}`;
              const isExpanded = expandedGroup === groupKey;
              const pendingCount = group.items.filter((i) => i.status !== 'paid').length;
              const dueDays =
                (new Date(group.latestDue).getTime() - Date.now()) / 86400000;
              const dueColor = dueDays <= 3 ? mc.redSoft : dueDays <= 7 ? mc.amber : mc.textDim;
              const initial = (group.personName || '?').trim().charAt(0).toUpperCase();
              return (
                <View key={groupKey} style={[idx > 0 && styles.rowDivider]}>
                  <PressScale
                    onPress={() => setExpandedGroup(isExpanded ? null : groupKey)}
                    scale={0.99}
                    style={styles.rowItem}
                  >
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: group.type === 'lent' ? mc.redDim : mc.skyDim },
                      ]}
                    >
                      <Text
                        style={[
                          styles.avatarText,
                          { color: group.type === 'lent' ? mc.redSoft : mc.sky },
                        ]}
                      >
                        {initial}
                      </Text>
                    </View>
                    <View style={styles.itemLeft}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {group.personName}
                      </Text>
                      <View style={styles.metaRow}>
                        <Text style={styles.itemSubtitle}>
                          {group.items.length} txns · {pendingCount} pending
                        </Text>
                        <View style={styles.dueChip}>
                          <Text style={[styles.dueChipText, { color: group.total < 0 ? mc.amber : dueColor }]}>
                            {group.total < 0 ? (
                              <>Credit {formatCurrency(-group.total)}</>
                            ) : (
                              <>
                                Due{' '}
                                {group.latestDue.toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </>
                            )}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <View style={styles.itemRightCol}>
                      <Text
                        style={[
                          styles.itemAmount,
                          { color: group.type === 'lent' ? mc.mint : mc.redSoft },
                        ]}
                      >
                        {group.total < 0
                          ? `Credit ${formatCurrency(-group.total)}`
                          : `${group.type === 'lent' ? '+' : '-'}${formatCurrency(group.total)}`}
                      </Text>
                      <PressScale
                        onPress={(e: any) => {
                          e?.stopPropagation?.();
                          copyGroupDetails({ personName: group.personName, items: group.items });
                        }}
                        scale={0.9}
                        accessibilityLabel="Share the list"
                        style={styles.copyBtn}
                      >
                        <Ionicons name="share-social-outline" size={14} color={mc.textDim} />
                      </PressScale>
                    </View>
                  </PressScale>

                  {isExpanded ? (
                    <View style={styles.expandedSection}>
                      <View style={styles.groupActions}>
                        <PressScale
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            openReceiveGroupModal({
                              personName: group.personName,
                              type: group.type as 'lent' | 'borrowed',
                              items: group.items,
                            });
                          }}
                          scale={0.95}
                          style={styles.receiveAllBtn}
                        >
                          <Ionicons
                            name={group.type === 'lent' ? 'download-outline' : 'cash-outline'}
                            size={12}
                            color={mc.white}
                          />
                          <Text style={styles.receiveAllText}>
                            {group.type === 'lent' ? 'Receive' : 'Pay back'}
                          </Text>
                        </PressScale>
                        <PressScale
                          onPress={(e: any) => {
                            e?.stopPropagation?.();
                            openReceiveLog({
                              personName: group.personName,
                              type: group.type as 'lent' | 'borrowed',
                            });
                          }}
                          scale={0.95}
                          style={styles.logBtn}
                        >
                          <Ionicons name="receipt-outline" size={12} color={mc.textDim} />
                          <Text style={styles.logBtnText}>Log</Text>
                        </PressScale>
                      </View>
                      {group.items.map((item) => {
                        const remaining = item.amount - (item.paidAmount || 0);
                        const isFullyPaid = item.status === 'paid';
                        return (
                          <PressScale
                            key={item.id}
                            onPress={() => openEditModal(item)}
                            scale={0.99}
                            style={[styles.subItem, isFullyPaid && { opacity: 0.5 }]}
                          >
                            <View style={styles.subItemLeft}>
                              <Text style={styles.subItemAmount}>
                                {remaining < 0 && (item.amount || 0) === 0
                                  ? `Advance credit ${formatCurrency(remaining)}`
                                  : `${item.type === 'lent' ? '+' : '-'}${formatCurrency(item.amount)}`}
                              </Text>
                              {(item.paidAmount || 0) > 0 &&
                              !(remaining < 0 && (item.amount || 0) === 0) ? (
                                <Text style={styles.subItemRemaining}>
                                  {remaining < 0
                                    ? `Excess held as advance credit: ${formatCurrency(-remaining)} — adjusts the next expense`
                                    : `Rem: ${formatCurrency(remaining)}`}
                                </Text>
                              ) : null}
                              <Text style={styles.subItemDate}>
                                {new Date(item.dueDate).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </Text>
                            </View>
                            <View style={styles.subItemRight}>
                              {item.note ? (
                                <Text style={styles.subItemNote} numberOfLines={1}>
                                  {item.note}
                                </Text>
                              ) : null}
                              {item.status === 'paid' ? (
                                <Ionicons name="checkmark-circle" size={14} color={mc.mint} />
                              ) : item.status === 'partial' ? (
                                <Ionicons name="time-outline" size={14} color={mc.amber} />
                              ) : null}
                              {!isFullyPaid ? (
                                <PressScale
                                  onPress={(e: any) => {
                                    e?.stopPropagation?.();
                                    openPaymentModal(item);
                                  }}
                                  scale={0.95}
                                  style={styles.payBtn}
                                >
                                  <Ionicons
                                    name="arrow-down-circle-outline"
                                    size={12}
                                    color={mc.mint}
                                  />
                                  <Text style={styles.payBtnText}>Receive</Text>
                                </PressScale>
                              ) : null}
                            </View>
                          </PressScale>
                        );
                      })}
                      {/* Summary: gap above the cashback note, gap above the
                          total, so the total always reads last. */}
                      <View style={styles.groupSummary}>
                        {(() => {
                          const cashback = groupCashbackPaise(group.items);
                          return cashback > 0 ? (
                            <Text style={styles.groupCashback}>
                              Cashback {formatCurrency(cashback)} not included in total
                            </Text>
                          ) : null;
                        })()}
                        <View style={styles.groupTotalRow}>
                          <Text style={styles.groupTotalLabel}>Total</Text>
                          <Text style={styles.groupTotalValue}>{formatNet(group.total)}</Text>
                        </View>
                      </View>
                      <PressScale
                        onPress={() => {
                          openAddModal();
                          setPersonName(group.personName);
                          setEntryType(group.type as 'lent' | 'borrowed');
                          setExpandedGroup(null);
                        }}
                        scale={0.97}
                        style={styles.addSubBtn}
                      >
                        <Ionicons name="add-circle-outline" size={15} color={mc.textDim} />
                        <Text style={styles.addSubBtnText}>Add transaction</Text>
                      </PressScale>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </Rise>

      {/* Optional income */}
      <Rise index={4}>
        <View style={styles.sectionHeader}>
          <Label>OPTIONAL INCOME ({formatCurrency(expectedTotal)})</Label>
          <PressScale onPress={openAddIncome} scale={0.9} accessibilityLabel="Add optional income">
            <Ionicons name="add" size={20} color={mc.redSoft} />
          </PressScale>
        </View>
        {expectedIncomes.length === 0 ? (
          <Card>
            <EmptyState
              icon="cash-outline"
              title="No optional income yet"
              subtitle="Add cashbacks and refunds you expect"
            />
          </Card>
        ) : (
          <View style={styles.listCard}>
            {expectedIncomes.map((item, idx) => (
              <PressScale
                key={item.id}
                onPress={() => openEditIncome(item)}
                scale={0.99}
                style={[styles.rowItem, idx > 0 && styles.rowDivider]}
              >
                <View style={[styles.avatar, { backgroundColor: mc.mintDim }]}>
                  <Ionicons name="cash-outline" size={17} color={mc.mint} />
                </View>
                <View style={styles.itemLeft}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.itemSubtitle} numberOfLines={1}>
                    {item.notes ||
                      new Date(item.date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                  </Text>
                </View>
                <Text style={[styles.itemAmount, { color: mc.mint }]}>+{formatCurrency(item.amount)}</Text>
              </PressScale>
            ))}
          </View>
        )}
      </Rise>

      {/* Add / Edit Entry Modal (unchanged design, restyled) */}
      {/* Add / Edit Entry Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="none"
        onRequestClose={closeAddModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScrollContent}>
            <Text style={styles.modalTitle}>
              {selectedItem ? 'Edit entry' : 'Add lent or borrowed'}
            </Text>

            {/* Lent vs Borrow toggle inside Modal */}
            <View style={styles.modalToggleRow}>
              <TouchableOpacity
                style={[styles.modalToggleBtn, entryType === 'lent' && styles.modalToggleBtnLent]}
                onPress={() => setEntryType('lent')}
              >
                <Text style={[styles.modalToggleText, entryType === 'lent' && styles.modalToggleTextActive]}>Lent</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalToggleBtn, entryType === 'borrowed' && styles.modalToggleBtnBorrowed]}
                onPress={() => setEntryType('borrowed')}
              >
                <Text style={[styles.modalToggleText, entryType === 'borrowed' && styles.modalToggleTextActive]}>Borrowed</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>PERSON</Text>
              <View style={styles.personInputWrap}>
                <Ionicons name="person-outline" size={17} color={mc.textDim} />
                <TextInput
                  style={styles.textInputInner}
                  placeholder="Enter name"
                  placeholderTextColor={mc.textGhost}
                  value={personName}
                  onChangeText={setPersonName}
                  autoCapitalize="words"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>TRANSACTION NAME</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Dinner split, Rent share"
                placeholderTextColor={mc.textFaint}
                value={notes}
                onChangeText={setNotes}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>AMOUNT (₹)</Text>
              <TextInput
                style={[styles.textInput, styles.amountInput]}
                placeholder="0.00"
                placeholderTextColor={mc.textGhost}
                keyboardType="decimal-pad"
                  maxLength={12}
                value={amount}
                onChangeText={(t) => setAmount(sanitizeMoneyInput(t))}
              />
            </View>

            {formCredit > 0 ? (
              <Text style={styles.creditHint}>
                {formatCurrency(formCredit)} advance credit is held for{' '}
                {personName.trim()} —{' '}
                {formCreditAppliedPreview > 0
                  ? `${formatCurrency(formCreditAppliedPreview)} of this entry will be adjusted against it automatically on save.`
                  : 'it will automatically adjust this expense on save.'}
              </Text>
            ) : null}

            {!selectedItem && (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>QUICK AMOUNT (₹)</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="0.00"
                    placeholderTextColor={mc.textFaint}
                    keyboardType="decimal-pad"
                    maxLength={12}
                    value={quickAmount}
                    onChangeText={(t) => setQuickAmount(sanitizeMoneyInput(t))}
                  />
                </View>

                {calcRow}
              </>
            )}

            {selectedItem && (
              <View style={styles.quickMathGroup}>
                <Text style={styles.paymentInfo}>
                  Existing outstanding: {formatCurrency(outstandingOf(selectedItem))}
                </Text>
                {outstandingOf(selectedItem) < 0 ? (
                  <Text style={styles.creditHint}>
                    This is advance credit (excess received earlier). It will
                    automatically adjust the next expense added for{' '}
                    {selectedItem.personName}
                    {selectedItem.type === 'lent' ? ' (lent)' : ' (borrowed)'}.
                    Delete this row only if you want to discard the credit.
                  </Text>
                ) : null}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>QUICK AMOUNT (₹)</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="0.00"
                    placeholderTextColor={mc.textFaint}
                    keyboardType="decimal-pad"
                    maxLength={12}
                    value={quickAmount}
                    onChangeText={(t) => setQuickAmount(sanitizeMoneyInput(t))}
                  />
                </View>
                {calcRow}
              </View>
            )}

            {customPercentVisible ? (
              <View style={styles.customPctRow}>
                <View style={styles.customPctInputWrap}>
                  <TextInput
                    style={styles.customPctInput}
                    placeholder="Percentage"
                    placeholderTextColor={mc.textFaint}
                    keyboardType="decimal-pad"
                    maxLength={6}
                    value={customPercent}
                    onChangeText={(t) =>
                      setCustomPercent(t.replace(/[^0-9.]/g, '').slice(0, 6))
                    }
                  />
                  <Text style={styles.customPctSuffix}>%</Text>
                </View>
                <TouchableOpacity
                  style={styles.customPctApply}
                  onPress={applyCustomPercent}
                  accessibilityLabel="Apply custom percentage"
                  accessibilityRole="button"
                >
                  <Text style={styles.customPctApplyText}>Apply</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.inputLabel}>CASHBACK (₹)</Text>
                <Text style={styles.labelHint}>NOT INCLUDED IN TOTAL</Text>
              </View>
              <TextInput
                style={styles.textInput}
                placeholder="0.00"
                placeholderTextColor={mc.textFaint}
                keyboardType="decimal-pad"
                maxLength={12}
                value={cashbackAmount}
                onChangeText={(t) => setCashbackAmount(sanitizeMoneyInput(t))}
              />
            </View>

            {/* Date Picker trigger */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>DUE DATE</Text>
              <TouchableOpacity
                style={styles.datePickerTrigger}
                onPress={() => setDatePickerVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons name="calendar-outline" size={18} color={mc.redSoft} />
                <Text style={styles.datePickerText}>
                  {selectedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalButtons}>
              {selectedItem && (
                <TouchableOpacity
                  style={[styles.modalBtn, styles.modalBtnDelete]}
                  onPress={handleDelete}
                >
                  <Text style={styles.modalBtnTextDelete}>Delete</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={closeAddModal}
              >
                <Text style={styles.modalBtnTextCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSave]}
                onPress={handleSave}
              >
                <Text style={styles.modalBtnTextSave}>Save</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Date Picker Custom Modal */}
      <CalendarPicker
        visible={datePickerVisible}
        selected={selectedDate}
        onSelect={(d) => { setSelectedDate(d); setDatePickerVisible(false); }}
        onClose={() => setDatePickerVisible(false)}
      />

      {/* Expected Income Modal */}
      <Modal visible={incomeModalVisible} transparent animationType="none" onRequestClose={() => setIncomeModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{incomeEditItem ? 'Edit Expected Income' : 'Add Expected Income'}</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>NAME</Text>
              <TextInput style={styles.textInput} placeholder="Cashback, refund, etc." placeholderTextColor={mc.textFaint} value={incomeName} onChangeText={setIncomeName} />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>AMOUNT (₹)</Text>
              <TextInput style={styles.textInput} placeholder="0.00" placeholderTextColor={mc.textFaint} keyboardType="decimal-pad"
                  maxLength={12} value={incomeAmount} onChangeText={(t) => setIncomeAmount(sanitizeMoneyInput(t))} />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>EXPECTED DATE</Text>
              <TouchableOpacity style={styles.datePickerTrigger} onPress={() => setIncomeDatePickerVisible(true)} activeOpacity={0.8}>
                <Ionicons name="calendar-outline" size={18} color={mc.text} />
                <Text style={styles.datePickerText}>
                  {incomeDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>NOTES (OPTIONAL)</Text>
              <TextInput style={styles.textInput} placeholder="Optional notes" placeholderTextColor={mc.textFaint} value={incomeNotes} onChangeText={setIncomeNotes} />
            </View>

            <View style={styles.modalButtons}>
              {incomeEditItem && (
                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnDelete]} onPress={handleIncomeDelete}>
                  <Text style={styles.modalBtnTextDelete}>Delete</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setIncomeModalVisible(false)}>
                <Text style={styles.modalBtnTextCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSave]} onPress={handleIncomeSave}>
                <Text style={styles.modalBtnTextSave}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <CalendarPicker
        visible={incomeDatePickerVisible}
        selected={incomeDate}
        onSelect={(d) => { setIncomeDate(d); setIncomeDatePickerVisible(false); }}
        onClose={() => setIncomeDatePickerVisible(false)}
      />

      {/* Mark Payment Modal */}
      <Modal visible={paymentModalVisible} transparent animationType="none" onRequestClose={() => setPaymentModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Mark Payment</Text>
            {paymentItem && (
              <>
                <Text style={styles.paymentInfo}>
                  {paymentItem.personName} · Total: {formatCurrency(paymentItem.amount)}
                </Text>
                {(paymentItem.paidAmount || 0) > 0 && (
                  <Text style={styles.paymentInfo}>
                    Already paid: {formatCurrency(paymentItem.paidAmount || 0)} · Remaining: {formatCurrency(paymentItem.amount - (paymentItem.paidAmount || 0))}
                  </Text>
                )}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>PAYMENT RECEIVED (₹)</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="0.00"
                    placeholderTextColor={mc.textFaint}
                    keyboardType="decimal-pad"
                  maxLength={12}
                    value={paymentAmount}
                    onChangeText={(t) => setPaymentAmount(sanitizeMoneyInput(t))}
                    autoFocus
                  />
                </View>
                {paymentExcess > 0 ? (
                  <Text style={styles.creditHint}>
                    {formatCurrency(paymentExcess)} is more than the{' '}
                    {formatCurrency(paymentRemaining)} outstanding — the excess
                    will be kept as advance credit (negative balance) for{' '}
                    {paymentItem?.personName} and adjusted on the next expense.
                  </Text>
                ) : null}
                <View style={styles.modalButtons}>
                  <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setPaymentModalVisible(false)}>
                    <Text style={styles.modalBtnTextCancel}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSave]} onPress={handleMarkPayment}>
                    <Text style={styles.modalBtnTextSave}>Mark Paid</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
      <Modal visible={!!receiveGroup} transparent animationType="none" onRequestClose={() => setReceiveGroup(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {receiveGroup?.type === 'lent' ? 'Receive —' : 'Pay back —'} {receiveGroup?.personName}
            </Text>
            <Text style={styles.paymentInfo}>
              Applied oldest-first: fully covered entries are removed, a
              partially covered entry is reduced by the remainder. Anything
              extra is kept as advance credit (negative balance) and adjusts
              the next expense for this person.
            </Text>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                {receiveGroup?.type === 'lent' ? 'AMOUNT RECEIVED (₹)' : 'AMOUNT PAID (₹)'}
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="0.00"
                placeholderTextColor={mc.textFaint}
                keyboardType="decimal-pad"
                  maxLength={12}
                value={receiveAmount}
                onChangeText={(t) => setReceiveAmount(sanitizeMoneyInput(t))}
                autoFocus
              />
            </View>
            {receiveExcess > 0 ? (
              <Text style={styles.creditHint}>
                {formatCurrency(receiveExcess)} is more than the{' '}
                {formatCurrency(receivePositiveOutstanding)} outstanding — the
                excess will be stored as advance credit (negative balance) for{' '}
                {receiveGroup?.personName} and adjusted on the next expense.
              </Text>
            ) : null}
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setReceiveGroup(null)}>
                <Text style={styles.modalBtnTextCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSave]} onPress={handleGroupReceive}>
                <Text style={styles.modalBtnTextSave}>Confirm</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.logLink}
              onPress={() => {
                if (receiveGroup) {
                  openReceiveLog({ personName: receiveGroup.personName, type: receiveGroup.type });
                }
              }}
            >
              <Ionicons name="receipt-outline" size={12} color={mc.text} />
              <Text style={styles.logLinkText}>Receive log</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={receiveLogVisible} transparent animationType="none" onRequestClose={() => setReceiveLogVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {logPerson && !logShowAll ? `Receive Log — ${logPerson.personName}` : 'Receive Log'}
            </Text>
            {logPerson ? (
              <View style={styles.logToggleWrap}>
                <SegmentedControl
                  options={[
                    { key: 'person', label: 'This person' },
                    { key: 'all', label: 'All people' },
                  ]}
                  value={logShowAll ? 'all' : 'person'}
                  onChange={(k) => setLogShowAll(k === 'all')}
                />
              </View>
            ) : null}
            <ScrollView style={styles.logScroll} showsVerticalScrollIndicator={false}>
              {visibleReceiveLog.length === 0 ? (
                <Text style={styles.logEmpty}>
                  {logPerson && !logShowAll
                    ? `No receive activity for ${logPerson.personName} yet.`
                    : 'No receive activity yet.'}
                </Text>
              ) : (
                visibleReceiveLog.map((entry) => (
                  <View key={entry.id} style={styles.logEntry}>
                    <View style={styles.logEntryHeader}>
                      <Text style={styles.logEntryName}>
                        {entry.personName} · {entry.type === 'lent' ? 'lent' : 'borrowed'}
                      </Text>
                      <Text style={styles.logEntryAmount}>{formatCurrency(entry.amount)}</Text>
                    </View>
                    <Text style={styles.logEntryDate}>
                      {new Date(entry.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })}
                    </Text>
                    {entry.breakdown.map((b, i) => (
                      <Text key={`${entry.id}_bd_${i}`} style={styles.logBreakdown}>
                        {b.label} — {formatCurrency(b.applied)} ({new Date(b.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})
                      </Text>
                    ))}
                    {entry.unapplied > 0 && (
                      <Text style={styles.logUnapplied}>
                        Advance credit held (negative balance): {formatCurrency(entry.unapplied)} — adjusts the next expense
                      </Text>
                    )}
                  </View>
                ))
              )}
            </ScrollView>
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setReceiveLogVisible(false)}>
                <Text style={styles.modalBtnTextCancel}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    flex: 1,
    fontSize: 19,
    fontWeight: '500',
    color: mc.text,
  },
  sectionSub: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 10,
  },

  moneyValue: {
    fontSize: 34,
    fontWeight: '500',
    marginVertical: 6,
  },
  shareBar: {
    marginVertical: 10,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 11,
    color: mc.textDim,
    maxWidth: 90,
  },

  listCard: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    overflow: 'hidden',
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'transparent',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '500',
  },
  itemLeft: {
    flex: 1,
    minWidth: 0,
  },
  itemTitle: {
    fontSize: 15,
    color: mc.text,
  },
  itemSubtitle: {
    fontSize: 11,
    color: mc.textDim,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
  },
  dueChip: {
    backgroundColor: mc.raised,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  dueChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  itemRightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  copyBtn: {
    alignSelf: 'flex-end',
  },
  itemAmount: {
    fontSize: 15,
    fontWeight: '500',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 30,
  },
  emptyText: {
    fontSize: 14,
    color: mc.textDim,
    marginTop: 8,
  },

  expandedSection: {
    backgroundColor: mc.raised,
    borderRadius: mr.row,
    marginHorizontal: 10,
    marginBottom: 10,
    padding: 10,
    gap: 8,
  },
  groupSummary: {
    marginTop: 4,
    gap: 8,
  },
  groupCashback: {
    fontSize: 11,
    color: mc.amber,
  },
  groupTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupTotalLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.textDim,
  },
  groupTotalValue: {
    fontSize: 15,
    fontWeight: '700',
    color: mc.text,
  },
  groupActions: {
    flexDirection: 'row',
    gap: 8,
  },
  receiveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: mc.red,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  receiveAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.white,
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: mc.raised,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  logBtnText: {
    fontSize: 12,
    color: mc.textDim,
    fontWeight: '600',
  },
  subItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.card,
    borderRadius: 16,
    padding: 10,
  },
  subItemLeft: {
    flex: 1,
    minWidth: 0,
  },
  subItemAmount: {
    fontSize: 14,
    color: mc.text,
    fontWeight: '500',
  },
  subItemDate: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 2,
  },
  subItemRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  subItemNote: {
    fontSize: 11,
    color: mc.textDim,
    maxWidth: 140,
  },
  subItemRemaining: {
    fontSize: 11,
    color: mc.amber,
    marginTop: 2,
  },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: mc.mintDim,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  payBtnText: {
    fontSize: 11,
    color: mc.mint,
    fontWeight: '600',
  },
  addSubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 8,
  },
  addSubBtnText: {
    fontSize: 13,
    color: mc.textDim,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
    marginLeft: 2,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: mc.card,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 12,
    maxHeight: '92%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.5,
    shadowRadius: 30,
    elevation: 24,
  },
  modalScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '500',
    color: mc.text,
  },
  modalToggleRow: {
    flexDirection: 'row',
    backgroundColor: mc.raised,
    borderRadius: 20,
    padding: 4,
  },
  modalToggleBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  modalToggleBtnLent: {
    backgroundColor: mc.red,
  },
  modalToggleBtnBorrowed: {
    backgroundColor: mc.red,
  },
  modalToggleText: {
    fontSize: 14,
    color: mc.textDim,
  },
  modalToggleTextActive: {
    color: mc.white,
    fontWeight: '500',
  },
  personInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.raised,
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
  },
  textInputInner: {
    flex: 1,
    paddingVertical: 0,
    color: mc.text,
    fontSize: 15,
  },
  amountInput: {
    fontSize: 20,
    paddingVertical: 10,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: mc.textDim,
    paddingHorizontal: 4,
  },
  textInput: {
    backgroundColor: mc.raised,
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
    paddingVertical: 12,
    color: mc.text,
    fontSize: 15,
  },
  quickMathGroup: {
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  labelHint: {
    fontSize: 9,
    letterSpacing: 1,
    fontWeight: '600',
    color: mc.amber,
  },
  calcRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: mc.raised,
    borderRadius: 18,
    padding: 8,
  },
  calcBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: mc.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calcBtnActive: {
    borderColor: mc.amber,
    backgroundColor: mc.amberDim,
  },
  calcBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: mc.text,
  },
  customPctRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch',
  },
  customPctInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: mc.raised,
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
  },
  customPctInput: {
    flex: 1,
    color: mc.text,
    fontSize: 15,
    paddingVertical: 0,
  },
  customPctSuffix: {
    fontSize: 15,
    fontWeight: '600',
    color: mc.amber,
    marginLeft: 6,
  },
  customPctApply: {
    paddingHorizontal: 18,
    borderRadius: 18,
    backgroundColor: mc.amberDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customPctApplyText: {
    fontSize: 14,
    fontWeight: '600',
    color: mc.amber,
  },
  datePickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.raised,
    borderRadius: 18,
    paddingHorizontal: 14,
    height: 48,
  },
  datePickerText: {
    fontSize: 15,
    color: mc.text,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnCancel: {
    flex: 1,
    backgroundColor: mc.raised,
  },
  modalBtnDelete: {
    backgroundColor: mc.redDim,
  },
  modalBtnSave: {
    flex: 1.4,
    backgroundColor: mc.red,
  },
  modalBtnTextCancel: {
    fontSize: 14,
    color: mc.textDim,
  },
  modalBtnTextDelete: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '600',
  },
  modalBtnTextSave: {
    fontSize: 16,
    color: mc.white,
    fontWeight: '500',
  },
  paymentInfo: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: -2,
  },
  creditHint: {
    fontSize: 12,
    color: mc.amber,
    lineHeight: 16,
    marginTop: 2,
  },
  logLink: {
    paddingVertical: 8,
  },
  logLinkText: {
    fontSize: 13,
    color: mc.sky,
    fontWeight: '600',
  },
  logToggleWrap: {
    marginBottom: 10,
  },
  logScroll: {
    maxHeight: 320,
    marginBottom: 8,
  },
  logEmpty: {
    fontSize: 13,
    color: mc.textDim,
    paddingVertical: 18,
    textAlign: 'center',
  },
  logEntry: {
    backgroundColor: mc.raised,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  logEntryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  logEntryName: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.text,
    flex: 1,
  },
  logEntryAmount: {
    fontSize: 13,
    color: mc.mint,
    fontWeight: '600',
  },
  logEntryDate: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 4,
  },
  logBreakdown: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 6,
    lineHeight: 15,
  },
  logUnapplied: {
    fontSize: 11,
    color: mc.amber,
    marginTop: 6,
  },
});
