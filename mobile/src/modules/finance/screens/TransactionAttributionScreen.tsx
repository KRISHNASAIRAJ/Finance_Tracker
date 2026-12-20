/**
 * TransactionAttributionScreen — "who was this expense for?"
 *
 * Opened from the receipt after saving a transaction. Defaults to the user
 * ("for me"); the friends toggle reveals the person, the entry to add the
 * amount to (or a new one) and the cashback deductions, all backed by the
 * Lent/Borrowed receivables ledger.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Card, Label, PressScale, Screen, Toggle, TopBar } from '../../../shared/components/meridian';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import { useAuth } from '../../../services/AuthProvider';
import { applyPercentDiscountPaise, useFinanceStore } from '../store';
import { transactionName, transactionNote } from '../categoryLearning';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { styles } from './TransactionAttributionScreen.styles';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'TransactionAttribution'>;
type Route = RouteProp<FinanceStackParamList, 'TransactionAttribution'>;

const formatRupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function TransactionAttributionScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { transactionId, prefillPerson } = route.params ?? {};
  const { user } = useAuth();

  const transaction = useFinanceStore((s) => s.transactions.find((t) => t.id === transactionId));
  const receivables = useFinanceStore((s) => s.receivables);
  const addReceivable = useFinanceStore((s) => s.addReceivable);
  const editReceivable = useFinanceStore((s) => s.editReceivable);
  const editTransaction = useFinanceStore((s) => s.editTransaction);

  const [forFriend, setForFriend] = useState(!!prefillPerson);
  const [person, setPerson] = useState(prefillPerson ?? '');
  const [newPerson, setNewPerson] = useState('');
  /** The expense name, editable here (it is the payee shown everywhere). */
  const [expenseName, setExpenseName] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [cashback, setCashback] = useState('');
  const [customPercent, setCustomPercent] = useState('');
  const [customPercentVisible, setCustomPercentVisible] = useState(false);
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
  const [calendarVisible, setCalendarVisible] = useState(false);
  /** Focuses the free-text person field from the "New person" chip. */
  const newPersonRef = useRef<TextInput>(null);

  // The transaction may hydrate after mount; seed the editable fields once.
  const seededRef = useRef(false);
  useEffect(() => {
    if (transaction && !seededRef.current) {
      seededRef.current = true;
      setAmountInput(String(transaction.amount / 100));
      setExpenseName(transactionName(transaction));
    }
  }, [transaction]);

  const amountPaise = useMemo(() => {
    const v = parseFloat(amountInput);
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
  }, [amountInput]);
  const quickPaise = useMemo(() => {
    const v = parseFloat(quickAmount);
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
  }, [quickAmount]);

  // Only people with a lent entry: a borrowed entry is the other direction.
  const people = useMemo(
    () =>
      [
        ...new Set(
          receivables
            .filter((r) => r.type === 'lent')
            .map((r) => r.personName)
            .filter(Boolean),
        ),
      ],
    [receivables],
  );
  const entries = useMemo(
    () =>
      receivables
        .filter((r) => r.type === 'lent' && r.personName === person)
        .map((r) => ({ ...r, outstanding: Math.max(0, r.amount - r.paidAmount) })),
    [receivables, person],
  );

  const pickPerson = (name: string) => {
    setPerson(name);
    setTargetId(null);
  };

  // Same calculator as the Lent / Borrowed form: + / − apply the quick
  // amount, −5% and a custom % deduct and record the exact paise as cashback.
  const addCashbackPaise = (deductedPaise: number) => {
    if (deductedPaise <= 0) return;
    const currentPaise = Math.round((parseFloat(cashback) || 0) * 100);
    setCashback(((currentPaise + deductedPaise) / 100).toString());
  };

  const applyPlusMinus = (sign: 1 | -1) => {
    if (quickPaise <= 0) {
      Alert.alert('Enter the quick amount first');
      return;
    }
    const result = sign > 0 ? amountPaise + quickPaise : Math.max(0, amountPaise - quickPaise);
    setAmountInput((result / 100).toString());
    setQuickAmount('');
  };

  const applyPercent = (pct: number) => {
    if (quickPaise > 0) {
      const discounted = applyPercentDiscountPaise(quickPaise, pct);
      setAmountInput(((amountPaise + discounted.amountPaise) / 100).toString());
      addCashbackPaise(discounted.deductedPaise);
      setQuickAmount('');
      return;
    }
    if (amountPaise <= 0) {
      Alert.alert('Enter the amount first');
      return;
    }
    const discounted = applyPercentDiscountPaise(amountPaise, pct);
    setAmountInput((discounted.amountPaise / 100).toString());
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

  /** Write the edited name back into the transaction's notes ("name — note"). */
  const persistName = () => {
    if (!transaction) return;
    const name = expenseName.trim();
    if (!name || name === transactionName(transaction)) return;
    const note = transactionNote(transaction);
    editTransaction(transaction.id, { notes: note ? `${name} — ${note}` : name }, user?.id);
  };

  const save = () => {
    if (!forFriend) {
      persistName();
      navigation.goBack();
      return;
    }
    const finalPerson = (person || newPerson).trim();
    if (!finalPerson) {
      alert('Choose the person this expense is for');
      return;
    }
    if (amountPaise <= 0) {
      alert('Enter a valid amount');
      return;
    }
    const cashbackPaise = Math.max(0, Math.round((parseFloat(cashback) || 0) * 100));

    if (targetId) {
      const target = receivables.find((r) => r.id === targetId);
      if (target) {
        editReceivable(
          target.id,
          {
            amount: target.amount + amountPaise,
            cashback: (target.cashback ?? 0) + cashbackPaise,
          },
          user?.id,
        );
      }
    } else {
      addReceivable(
        {
          personName: finalPerson,
          amount: amountPaise,
          paidAmount: 0,
          dueDate: dueDate.toISOString(),
          note: expenseName.trim() || transaction?.notes || 'Friend expense',
          type: 'lent',
          status: 'pending',
          cashback: cashbackPaise,
        },
        user?.id,
      );
    }
    persistName();
    navigation.goBack();
  };

  return (
    <Screen bottomInset={36}>
      <TopBar title="Who was this for?" onBack={() => navigation.goBack()} variant="center" />

      <Card style={styles.summaryCard}>
        <TextInput
          style={styles.summaryName}
          value={expenseName}
          onChangeText={setExpenseName}
          placeholder="Expense name"
          placeholderTextColor={mc.textGhost}
          accessibilityLabel="Expense name"
        />
        <Text style={styles.summaryAmount}>{formatRupees(amountPaise)}</Text>
      </Card>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleLabel}>{forFriend ? 'For friends' : 'For me'}</Text>
        <Toggle value={forFriend} onChange={setForFriend} accessibilityLabel="This expense is for friends" />
      </View>

      {forFriend ? (
        <>
          <Label style={styles.sectionLabel}>PERSON</Label>
          <View style={styles.chipRow}>
            {people.map((name) => {
              const active = person === name;
              return (
                <PressScale
                  key={name}
                  onPress={() => pickPerson(name)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                    {name}
                  </Text>
                </PressScale>
              );
            })}
            <PressScale
              onPress={() => {
                setPerson('');
                newPersonRef.current?.focus();
              }}
              style={styles.chip}
              accessibilityLabel="Add a new person"
            >
              <Ionicons name="add" size={14} color={mc.textDim} />
              <Text style={styles.chipText}>New person</Text>
            </PressScale>
          </View>
          <TextInput
            ref={newPersonRef}
            style={styles.input}
            value={newPerson}
            onChangeText={(t) => {
              setNewPerson(t);
              if (person) setPerson('');
            }}
            placeholder="Or a new person"
            placeholderTextColor={mc.textGhost}
          />

          {person ? (
            <>
              <Label style={styles.sectionLabel}>ADD TO</Label>
              <PressScale
                onPress={() => setTargetId(null)}
                style={[styles.entryRow, targetId === null && styles.entryRowActive]}
              >
                <View style={styles.entryMain}>
                  <Text style={styles.entryTitle}>New entry</Text>
                  <Text style={styles.entrySub}>
                    {formatRupees(amountPaise)} owed by {person} · due{' '}
                    {dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </Text>
                </View>
                {targetId === null ? <Text style={styles.entryCheck}>✓</Text> : null}
              </PressScale>
              {entries.map((r) => {
                const active = targetId === r.id;
                return (
                  <PressScale
                    key={r.id}
                    onPress={() => setTargetId(r.id)}
                    style={[styles.entryRow, active && styles.entryRowActive]}
                  >
                    <View style={styles.entryMain}>
                      <Text style={styles.entryTitle} numberOfLines={1}>
                        {r.note || 'Lent entry'}
                      </Text>
                      <Text style={styles.entrySub}>
                        {formatRupees(r.outstanding)} outstanding
                        {r.dueDate
                          ? ` · due ${new Date(r.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                          : ''}
                        {' · '}adds {formatRupees(amountPaise)}
                      </Text>
                    </View>
                    {active ? <Text style={styles.entryCheck}>✓</Text> : null}
                  </PressScale>
                );
              })}
            </>
          ) : null}

          <Label style={styles.sectionLabel}>AMOUNT (₹)</Label>
          <TextInput
            style={styles.input}
            value={amountInput}
            onChangeText={(t) => setAmountInput(sanitizeMoneyInput(t))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={mc.textGhost}
          />

          <View style={styles.calcRow}>
            <TextInput
              style={[styles.input, styles.quickInput]}
              value={quickAmount}
              onChangeText={(t) => setQuickAmount(sanitizeMoneyInput(t))}
              keyboardType="decimal-pad"
              placeholder="Quick ₹"
              placeholderTextColor={mc.textGhost}
            />
            <PressScale
              onPress={() => applyPlusMinus(1)}
              style={styles.calcBtn}
              accessibilityLabel="Add quick amount"
            >
              <Ionicons name="add" size={18} color={mc.mint} />
            </PressScale>
            <PressScale
              onPress={() => applyPlusMinus(-1)}
              style={styles.calcBtn}
              accessibilityLabel="Subtract quick amount"
            >
              <Ionicons name="remove" size={18} color={mc.redSoft} />
            </PressScale>
            <PressScale
              onPress={() => applyPercent(5)}
              style={styles.calcBtn}
              accessibilityLabel="Deduct 5 percent as cashback"
            >
              <Text style={[styles.calcText, { color: mc.amber }]}>−5%</Text>
            </PressScale>
            <PressScale
              onPress={() => setCustomPercentVisible((v) => !v)}
              style={styles.calcBtn}
              accessibilityLabel="Custom percentage"
            >
              <Text style={[styles.calcText, { color: mc.text }]}>%</Text>
            </PressScale>
          </View>

          {customPercentVisible ? (
            <View style={styles.cashbackRow}>
              <TextInput
                style={[styles.input, styles.cashbackInput]}
                value={customPercent}
                onChangeText={setCustomPercent}
                keyboardType="decimal-pad"
                placeholder="Percent"
                placeholderTextColor={mc.textGhost}
              />
              <PressScale onPress={applyCustomPercent} style={styles.percentBtn}>
                <Text style={styles.percentText}>Apply</Text>
              </PressScale>
            </View>
          ) : null}

          <Label style={styles.sectionLabel}>CASHBACK (₹)</Label>
          <TextInput
            style={styles.input}
            value={cashback}
            onChangeText={(t) => setCashback(sanitizeMoneyInput(t))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={mc.textGhost}
          />

          {!targetId ? (
            <>
              <Label style={styles.sectionLabel}>DUE DATE</Label>
              <TouchableOpacity
                style={styles.dateTrigger}
                activeOpacity={0.8}
                onPress={() => setCalendarVisible(true)}
              >
                <Text style={styles.dateText}>
                  {dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </TouchableOpacity>
            </>
          ) : null}
        </>
      ) : null}

      <PressScale onPress={save} style={styles.saveBtn}>
        <Text style={styles.saveText}>{forFriend ? 'Save for friend' : 'Done'}</Text>
      </PressScale>

      <CalendarPicker
        visible={calendarVisible}
        selected={dueDate}
        onSelect={setDueDate}
        onClose={() => setCalendarVisible(false)}
      />
    </Screen>
  );
}
