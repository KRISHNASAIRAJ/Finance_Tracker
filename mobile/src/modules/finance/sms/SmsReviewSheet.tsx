/**
 * SmsReviewSheet — the confirm/edit sheet for one captured bank message.
 *
 * Extracted from CardSmsInboxScreen so the same review can happen from the
 * Smart Capturing hub without bouncing to the inbox first. It owns its form
 * state, the learning of corrected types/card mappings, and the apply/ignore
 * actions; the host only decides which entry is open.
 */
import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { PressScale, Toggle } from '../../../shared/components/meridian';
import { useAuth } from '../../../services/AuthProvider';
import { formatPaise, formatWhen, kindIcon } from './smsPresentation';
import {
  applySmsMerchantHint,
  autoSmsKind,
  learnedSmsKind,
  sheetKindLabel,
  smsKindOptions,
  smsMerchantKey,
  smsTemplateKey,
  suggestedSmsKind,
  type SheetKind,
} from './smsLearning';
import { findAccountForSms, findCardForSms, useFinanceStore, type SmsInboxEntry } from '../store';
import { usePeopleStore } from '../../people/store';
import { isHpPayFuelPayment } from './hpFuel';
import { navigateToTabScreen } from '../../../navigation/deepNavigate';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import { styles } from '../screens/CardSmsInboxScreen.styles';

interface Props {
  entry: SmsInboxEntry | null;
  onClose: () => void;
}

export default function SmsReviewSheet({ entry, onClose }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<FinanceStackParamList>>();
  const { user } = useAuth();
  const insets = useContext(SafeAreaInsetsContext);
  const { height: windowHeight } = useWindowDimensions();

  const cards = useFinanceStore((s) => s.cards);
  const accounts = useFinanceStore((s) => s.accounts);
  const receivables = useFinanceStore((s) => s.receivables);
  const smsKindHints = useFinanceStore((s) => s.smsKindHints);
  const learnSmsKind = useFinanceStore((s) => s.learnSmsKind);
  const rememberSmsCard = useFinanceStore((s) => s.rememberSmsCard);
  const learnSmsMerchant = useFinanceStore((s) => s.learnSmsMerchant);
  const applySmsEntry = useFinanceStore((s) => s.applySmsEntry);
  const ignoreSmsEntry = useFinanceStore((s) => s.ignoreSmsEntry);
  const addReceivable = useFinanceStore((s) => s.addReceivable);
  const people = usePeopleStore((s) => s.people);

  const [kind, setKind] = useState<SheetKind>('spend');
  const [flagged, setFlagged] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  const [cardId, setCardId] = useState<string | undefined>(undefined);
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const [personName, setPersonName] = useState<string | undefined>(undefined);
  /** The credit is a refund / cashback, not money from a person. */
  const [notFromList, setNotFromList] = useState(false);
  /** The expense was paid for someone else: record a lent entry too. */
  const [forSomeone, setForSomeone] = useState(false);
  const [friendName, setFriendName] = useState<string | undefined>(undefined);

  // Hard cap for the scrolling part of the sheet: the Save button can never
  // be pushed off the bottom.
  const sheetListMax = Math.max(240, windowHeight - STATUS_BAR_TOP_INSET - 190);

  // Load the entry into the form. Store getters are read from getState so a
  // store update while the sheet is open can't wipe what the user typed.
  useEffect(() => {
    if (!entry) return;
    const p = entry.parsed;
    const st = useFinanceStore.getState();
    // The user's earlier correction for this template wins over the parser.
    setKind(suggestedSmsKind(p, st.smsKindHints));
    setFlagged(false);
    // A balance alert carries the account balance, not a spend amount.
    const paise = p.kind === 'balance' ? (p.availableBalancePaise ?? p.amountPaise) : p.amountPaise;
    setAmountInput(paise != null ? String(paise / 100) : '');
    setMerchantInput(applySmsMerchantHint(p, st.smsMerchantHints).merchant ?? '');
    const autoCard = findCardForSms(st.cards, p);
    // No digits in the message → reuse the card picked last time for this bank.
    setCardId(autoCard?.id ?? st.smsCardHints[p.bankKey ?? p.issuer ?? p.sender]);
    setAccountId(findAccountForSms(st.accounts, p)?.id);
    setPersonName(undefined);
    setPersonName(undefined);
    setForSomeone(false);
    setFriendName(undefined);
  }, [entry]);

  // People with lent money still outstanding, and their open entries.
  const lentPeople = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of receivables) {
      if (r.type !== 'lent') continue;
      const remaining = r.amount - (r.paidAmount || 0);
      if (remaining <= 0) continue;
      totals.set(r.personName, (totals.get(r.personName) ?? 0) + remaining);
    }
    return [...totals.entries()].map(([name, remaining]) => ({ name, remaining }));
  }, [receivables]);

  // Everyone you could have paid for: People plus existing lent entries.
  const friendNames = useMemo(() => {
    const names = new Set<string>();
    for (const r of receivables) if (r.personName.trim()) names.add(r.personName.trim());
    for (const p of people) if (p.name.trim()) names.add(p.name.trim());
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [receivables, people]);

  /** A changed type is a correction: remember it for this message template. */
  const rememberKind = () => {
    if (!entry) return;
    if (kind === autoSmsKind(entry.parsed)) return;
    learnSmsKind(smsTemplateKey(entry.parsed.redactedBody), kind);
  };

  const openNewPerson = () => {
    if (!entry) return;
    const amount = parseFloat(amountInput);
    navigation.navigate('LentBorrowed', {
      prefillAmountPaise: !isNaN(amount) && amount > 0 ? Math.round(amount * 100) : undefined,
      prefillNote: merchantInput.trim() || undefined,
      smsEntryId: entry.id,
    });
    onClose();
  };

  const saveSheet = () => {
    if (!entry) return;
    const amount = parseFloat(amountInput);
    if (isNaN(amount) || amount <= 0) {
      alert('Enter a valid amount');
      return;
    }
    const amountPaise = Math.round(amount * 100);

    if (kind === 'received') {
      if (notFromList) {
        if (!accountId) {
          alert('Pick the bank account this amount went to');
          return;
        }
        rememberKind();
        applySmsEntry(entry.id, { creditAccountId: accountId, amountPaise }, user?.id);
        onClose();
        return;
      }
      if (!personName) {
        alert('Pick the person this amount came from');
        return;
      }
      rememberKind();
      // Settle the person, not one entry: oldest due first, excess kept as
      // advance credit.
      applySmsEntry(entry.id, { settlePerson: personName, amountPaise }, user?.id);
      onClose();
      return;
    }

    if (kind === 'balance' && !accountId) {
      alert('Pick the bank account this balance belongs to');
      return;
    }
    if (kind === 'spend' && forSomeone && !friendName) {
      alert('Pick the person this was for');
      return;
    }
    rememberKind();
    // A renamed payee is a correction too: the next message from this UPI id
    // (or merchant) opens with the user's name instead of the bank's prose.
    const hintKey = smsMerchantKey(entry.parsed);
    const typedMerchant = merchantInput.trim();
    if (
      hintKey &&
      typedMerchant &&
      typedMerchant.toLowerCase() !== (entry.parsed.merchant ?? '').toLowerCase()
    ) {
      learnSmsMerchant(hintKey, typedMerchant);
    }
    if (cardId) {
      // Learn the manual mapping: the next alert from this bank preselects it.
      rememberSmsCard(entry.parsed.bankKey ?? entry.parsed.issuer ?? entry.parsed.sender, cardId);
    }
    applySmsEntry(entry.id, {
      kind,
      amountPaise,
      merchant: merchantInput.trim() || null,
      cardId: kind === 'balance' ? undefined : cardId,
      accountId: kind === 'balance' ? accountId : undefined,
      payFromAccountId: kind === 'payment' ? accountId : undefined,
    }, user?.id);
    // The card spend is real (the card was charged) AND the friend owes it
    // back, so both ledgers get the event: the spend and a lent entry.
    if (kind === 'spend' && forSomeone && friendName) {
      addReceivable({
        personName: friendName,
        amount: amountPaise,
        paidAmount: 0,
        note: merchantInput.trim() || 'Card spend',
        dueDate: new Date().toISOString(),
        type: 'lent',
      }, user?.id);
    }
    onClose();
  };

  const learnedKind = entry ? learnedSmsKind(entry.parsed, smsKindHints) : undefined;
  const kindOptions = entry ? smsKindOptions(entry.parsed, learnedKind) : [];
  /** An HP Pay / HPCL payment is reviewed as a fuel fill, not a card spend. */
  const hpFuel = entry ? isHpPayFuelPayment(entry.parsed) : false;

  const openFuelFill = () => {
    if (!entry) return;
    const amount = parseFloat(amountInput);
    const amountPaise =
      !isNaN(amount) && amount > 0 ? Math.round(amount * 100) : entry.parsed.amountPaise ?? undefined;
    navigateToTabScreen('GarageTab', 'AddFuelFill', {
      amountPaise,
      smsId: entry.id,
      station: merchantInput.trim() || entry.parsed.merchant || undefined,
    });
    onClose();
  };

  return (
    <Modal
      visible={!!entry}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.sheetOverlay, { paddingTop: STATUS_BAR_TOP_INSET }]}>
        <KeyboardAvoidingView
          style={styles.sheetFlex}
          behavior={Platform.OS === 'android' ? 'height' : 'padding'}
        >
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Confirm message</Text>
            <PressScale
              onPress={onClose}
              scale={0.9}
              style={styles.sheetClose}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={mc.text} />
            </PressScale>
          </View>

          <ScrollView
            style={[styles.sheetScroll, { maxHeight: sheetListMax }]}
            contentContainerStyle={[styles.sheetBody, { paddingBottom: 28 + (insets?.bottom ?? 0) }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* The full message, unclipped and readable */}
            <View style={styles.messageCard}>
              <View style={styles.messageMeta}>
                <Ionicons
                  name={entry ? kindIcon(entry) : 'mail-outline'}
                  size={14}
                  color={mc.textDim}
                />
                <Text style={styles.messageMetaText} numberOfLines={1}>
                  {[entry?.parsed.issuer, entry?.parsed.sender].filter(Boolean).join(' · ')}
                </Text>
                <Text style={styles.messageMetaText}>
                  {entry ? formatWhen(entry.parsed.receivedAt) : ''}
                </Text>
              </View>
              <Text style={styles.messageText} selectable>
                {entry?.parsed.redactedBody}
              </Text>
            </View>

            <PressScale
              onPress={() => setFlagged((v) => !v)}
              style={[styles.flagRow, flagged && styles.flagRowActive]}
              accessibilityLabel="Flag a wrong classification"
            >
              <Ionicons
                name={flagged ? 'flag' : 'flag-outline'}
                size={14}
                color={flagged ? mc.amber : mc.textDim}
              />
              <Text style={[styles.flagText, flagged && styles.flagTextActive]}>
                {flagged ? 'Pick the right type' : 'Wrong type?'}
              </Text>
              {learnedKind ? (
                <Text style={styles.learnedText}>Learned · {sheetKindLabel(learnedKind)}</Text>
              ) : null}
            </PressScale>

            <Text style={styles.sheetLabel}>Type</Text>
            <View style={styles.kindRow}>
              {kindOptions.map((k) => (
                <PressScale
                  key={k}
                  onPress={() => setKind(k)}
                  style={[styles.kindBtn, kind === k && styles.kindBtnActive]}
                  accessibilityRole="radio"
                >
                  <Ionicons
                    name={
                      k === 'balance'
                        ? 'wallet-outline'
                        : k === 'received'
                          ? 'cash-outline'
                          : k === 'spend'
                            ? 'card-outline'
                            : 'arrow-down-circle-outline'
                    }
                    size={15}
                    color={kind === k ? mc.text : mc.textDim}
                  />
                  <Text style={[styles.kindText, kind === k && styles.kindTextActive]}>
                    {sheetKindLabel(k)}
                  </Text>
                </PressScale>
              ))}
            </View>

            <Text style={styles.sheetLabel}>
              {kind === 'balance'
                ? 'Account balance (₹)'
                : kind === 'received'
                  ? 'Amount received (₹)'
                  : 'Amount (₹)'}
            </Text>
            <TextInput
              style={styles.sheetInput}
              value={amountInput}
              onChangeText={(t) => setAmountInput(sanitizeMoneyInput(t))}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={mc.textGhost}
              maxLength={12}
            />

            {kind === 'received' ? (
              <>
                <View style={styles.friendRow}>
                  <Text style={styles.friendLabel}>Not from my list</Text>
                  <Toggle
                    value={notFromList}
                    onChange={(v) => {
                      setNotFromList(v);
                      if (v) setPersonName(undefined);
                    }}
                    accessibilityLabel="This credit is not from a person"
                  />
                </View>
                {notFromList ? (
                  <>
                    <Text style={styles.sheetLabel}>Bank account</Text>
                    {accounts.length === 0 ? (
                      <Text style={styles.sheetHint}>
                        No bank accounts yet. Add one under Finance → Bank accounts.
                      </Text>
                    ) : (
                      <View style={styles.cardChips}>
                        {accounts.map((a) => (
                          <PressScale
                            key={a.id}
                            onPress={() => setAccountId(a.id)}
                            style={[styles.cardChip, accountId === a.id && styles.cardChipActive]}
                          >
                            <Text
                              style={[styles.cardChipText, accountId === a.id && styles.cardChipTextActive]}
                              numberOfLines={1}
                            >
                              {a.title}
                            </Text>
                          </PressScale>
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <>
                <Text style={styles.sheetLabel}>Person</Text>
                {lentPeople.length === 0 ? (
                  <Text style={styles.sheetHint}>
                    No lent money outstanding. Add an entry under Finance → Lent / borrowed.
                  </Text>
                ) : (
                  <View style={styles.peopleList}>
                    {lentPeople.map((p) => {
                      const active = personName === p.name;
                      return (
                        <PressScale
                          key={p.name}
                          onPress={() => {
                            setPersonName(p.name);
                          }}
                          style={[styles.personRow, active && styles.personRowActive]}
                        >
                          <View style={[styles.personAvatar, active && styles.personAvatarActive]}>
                            <Text style={[styles.personInitial, active && styles.personInitialActive]}>
                              {p.name.trim().charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <Text style={styles.personName} numberOfLines={1}>{p.name}</Text>
                          <Text style={[styles.personAmount, active && styles.personAmountActive]}>
                            {formatPaise(p.remaining)}
                          </Text>
                        </PressScale>
                      );
                    })}
                  </View>
                )}
                  </>
                )}
              </>
            ) : kind === 'balance' ? (
              <>
                <Text style={styles.sheetLabel}>Bank account</Text>
                {accounts.length === 0 ? (
                  <Text style={styles.sheetHint}>
                    No bank accounts yet. Add one under Finance → Bank accounts.
                  </Text>
                ) : (
                  <View style={styles.cardChips}>
                    {accounts.map((a) => (
                      <PressScale
                        key={a.id}
                        onPress={() => setAccountId(a.id)}
                        style={[styles.cardChip, accountId === a.id && styles.cardChipActive]}
                      >
                        <Text
                          style={[styles.cardChipText, accountId === a.id && styles.cardChipTextActive]}
                          numberOfLines={1}
                        >
                          {a.title}
                        </Text>
                      </PressScale>
                    ))}
                  </View>
                )}
              </>
            ) : (
              <>
                <Text style={styles.sheetLabel}>Merchant</Text>
                <TextInput
                  style={styles.sheetInput}
                  value={merchantInput}
                  onChangeText={setMerchantInput}
                  placeholder="Merchant"
                  placeholderTextColor={mc.textGhost}
                />

                {hpFuel ? null : (
                  <>
                    <Text style={styles.sheetLabel}>Card</Text>
                    {cards.length === 0 ? (
                      <Text style={styles.sheetHint}>No cards yet. Add one under Finance → Credit cards.</Text>
                    ) : (
                      <View style={styles.cardChips}>
                        {cards.map((c) => (
                          <PressScale
                            key={c.id}
                            onPress={() => setCardId(c.id)}
                            style={[styles.cardChip, cardId === c.id && styles.cardChipActive]}
                          >
                            <Text
                              style={[styles.cardChipText, cardId === c.id && styles.cardChipTextActive]}
                              numberOfLines={1}
                            >
                              {c.name} •••• {c.endingWith}
                            </Text>
                          </PressScale>
                        ))}
                      </View>
                    )}
                  </>
                )}

                {kind === 'payment' && !hpFuel ? (
                  <>
                    <Text style={styles.sheetLabel}>Paid from bank account</Text>
                    {accounts.length === 0 ? (
                      <Text style={styles.sheetHint}>No bank accounts yet.</Text>
                    ) : (
                      <View style={styles.cardChips}>
                        {accounts.map((a) => (
                          <PressScale
                            key={a.id}
                            onPress={() => setAccountId(accountId === a.id ? undefined : a.id)}
                            style={[styles.cardChip, accountId === a.id && styles.cardChipActive]}
                          >
                            <Text
                              style={[styles.cardChipText, accountId === a.id && styles.cardChipTextActive]}
                              numberOfLines={1}
                            >
                              {a.title}
                            </Text>
                          </PressScale>
                        ))}
                      </View>
                    )}
                  </>
                ) : null}

                {kind === 'spend' && !hpFuel ? (
                  <>
                    <View style={styles.friendRow}>
                      <Text style={styles.friendLabel}>For someone else</Text>
                      <Toggle
                        value={forSomeone}
                        onChange={(v) => {
                          setForSomeone(v);
                          if (!v) setFriendName(undefined);
                        }}
                        accessibilityLabel="This expense was for someone else"
                      />
                    </View>
                    {forSomeone ? (
                      <View style={styles.cardChips}>
                        {friendNames.map((name) => (
                          <PressScale
                            key={name}
                            onPress={() => setFriendName(name)}
                            style={[styles.cardChip, friendName === name && styles.cardChipActive]}
                          >
                            <Text
                              style={[styles.cardChipText, friendName === name && styles.cardChipTextActive]}
                              numberOfLines={1}
                            >
                              {name}
                            </Text>
                          </PressScale>
                        ))}
                        <PressScale onPress={openNewPerson} style={styles.cardChip}>
                          <Text style={styles.cardChipText}>+ New person</Text>
                        </PressScale>
                      </View>
                    ) : null}
                  </>
                ) : null}
              </>
            )}

            {/* Actions live in the scroll content: a pinned footer was
                ending up unreachable on some Android window layouts, and
                a confirm you cannot see is worse than one you scroll to. */}
            <View style={styles.sheetActions}>
              <PressScale style={styles.sheetBtnPrimary} onPress={hpFuel ? openFuelFill : saveSheet}>
                <Text style={styles.sheetBtnPrimaryText}>
                  {hpFuel ? 'Log fuel fill' : kind === 'received' ? 'Settle' : 'Save'}
                </Text>
              </PressScale>
              <View style={styles.sheetSecondaryRow}>
                <PressScale
                  style={styles.sheetCancelLink}
                  onPress={() => {
                    if (entry) ignoreSmsEntry(entry.id);
                    onClose();
                  }}
                >
                  <Text style={styles.sheetCancelLinkText}>Ignore</Text>
                </PressScale>
                <PressScale style={styles.sheetCancelLink} onPress={onClose}>
                  <Text style={styles.sheetCancelLinkText}>Cancel</Text>
                </PressScale>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
