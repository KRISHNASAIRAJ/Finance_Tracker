/**
 * TransactionAttributionScreen — "who was this expense for?"
 *
 * Opened from the receipt after saving a transaction. Defaults to the user
 * ("for me"); the friends toggle reveals the person, the entry to add the
 * amount to (or a new one) and the cashback deductions, all backed by the
 * Lent/Borrowed receivables ledger.
 */
import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { mc } from '../../../shared/theme/meridian';
import { Card, Label, PressScale, Screen, Toggle, TopBar } from '../../../shared/components/meridian';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import { useAuth } from '../../../services/AuthProvider';
import { useFinanceStore } from '../store';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { styles } from './TransactionAttributionScreen.styles';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'TransactionAttribution'>;
type Route = RouteProp<FinanceStackParamList, 'TransactionAttribution'>;

const formatRupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function TransactionAttributionScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { transactionId } = route.params ?? {};
  const { user } = useAuth();

  const transaction = useFinanceStore((s) => s.transactions.find((t) => t.id === transactionId));
  const receivables = useFinanceStore((s) => s.receivables);
  const addReceivable = useFinanceStore((s) => s.addReceivable);
  const editReceivable = useFinanceStore((s) => s.editReceivable);

  const [forFriend, setForFriend] = useState(false);
  const [person, setPerson] = useState('');
  const [newPerson, setNewPerson] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [cashback, setCashback] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
  const [calendarVisible, setCalendarVisible] = useState(false);

  const amountPaise = transaction?.amount ?? 0;

  const people = useMemo(
    () => [...new Set(receivables.map((r) => r.personName).filter(Boolean))],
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

  const applyFivePercent = () => {
    setCashback((Math.round(amountPaise * 0.05) / 100).toString());
  };

  const save = () => {
    if (!forFriend) {
      navigation.goBack();
      return;
    }
    const finalPerson = (person || newPerson).trim();
    if (!finalPerson) {
      alert('Choose the person this expense is for');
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
          note: transaction?.notes ?? 'Friend expense',
          type: 'lent',
          status: 'pending',
          cashback: cashbackPaise,
        },
        user?.id,
      );
    }
    navigation.goBack();
  };

  return (
    <Screen bottomInset={36}>
      <TopBar title="Who was this for?" onBack={() => navigation.goBack()} variant="center" />

      <Card style={styles.summaryCard}>
        <Text style={styles.summaryName} numberOfLines={1}>
          {transaction?.notes ?? 'Transaction'}
        </Text>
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
          </View>
          <TextInput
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
                  <Text style={styles.entrySub}>{formatRupees(amountPaise)} owed by {person}</Text>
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
                        {formatRupees(r.outstanding)} outstanding · adds {formatRupees(amountPaise)}
                      </Text>
                    </View>
                    {active ? <Text style={styles.entryCheck}>✓</Text> : null}
                  </PressScale>
                );
              })}
            </>
          ) : null}

          <Label style={styles.sectionLabel}>CASHBACK (₹)</Label>
          <View style={styles.cashbackRow}>
            <TextInput
              style={[styles.input, styles.cashbackInput]}
              value={cashback}
              onChangeText={(t) => setCashback(sanitizeMoneyInput(t))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={mc.textGhost}
            />
            <PressScale onPress={applyFivePercent} style={styles.percentBtn}>
              <Text style={styles.percentText}>5%</Text>
            </PressScale>
          </View>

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
