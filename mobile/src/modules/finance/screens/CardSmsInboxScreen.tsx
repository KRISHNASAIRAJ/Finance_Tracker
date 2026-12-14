/**
 * CardSmsInboxScreen — the review queue for auto-captured bank/card SMS.
 *
 * Messages are captured natively, scrubbed of OTP/CVV/PIN/full card number
 * and parsed in the finance store. Confident ones apply themselves; the rest
 * wait here for one tap. An OTP with no following transaction alert becomes
 * a "did the payment go through?" question.
 */
import React, { useCallback, useContext, useMemo, useState } from 'react';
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Card, Chip, Label, PressScale, Rise, Screen } from '../../../shared/components/meridian';
import { useAuth } from '../../../services/AuthProvider';
import {
  drainSmsCapture,
  getSmsCaptureStatus,
  isSmsCaptureSupported,
  openNotificationAccessSettings,
  requestSmsPermission,
  type SmsCaptureStatus,
} from '../../../services/smsCapture';
import { OTP_ASK_AFTER_MS } from '../sms/otpFollowUp';
import {
  autoSmsKind,
  learnedSmsKind,
  sheetKindLabel,
  smsKindOptions,
  smsTemplateKey,
  suggestedSmsKind,
  type SheetKind,
} from '../sms/smsLearning';
import { findAccountForSms, findCardForSms, useFinanceStore, type SmsInboxEntry } from '../store';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import { styles } from './CardSmsInboxScreen.styles';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'CardSmsInbox'>;

const EMPTY_STATUS: SmsCaptureStatus = {
  smsPermission: false,
  notificationAccess: false,
  spooled: 0,
  pendingOtps: 0,
};

const formatPaise = (paise: number | null): string =>
  paise == null ? '' : `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const formatWhen = (ms: number): string =>
  new Date(ms).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit',
  });

const kindIcon = (entry: SmsInboxEntry): keyof typeof Ionicons.glyphMap => {
  switch (entry.parsed.kind) {
    case 'payment': return 'arrow-down-circle-outline';
    case 'otp': return 'key-outline';
    case 'statement': return 'document-text-outline';
    case 'declined': return 'close-circle-outline';
    case 'balance': return 'wallet-outline';
    default: return 'card-outline';
  }
};

const kindColor = (entry: SmsInboxEntry): string => {
  switch (entry.parsed.kind) {
    case 'payment': return mc.mint;
    case 'otp': return mc.amber;
    case 'statement': return mc.violet;
    case 'declined': return mc.red;
    case 'balance': return mc.sky;
    default: return mc.sky;
  }
};

/**
 * The row headline. A balance alert is about the bank account, not a
 * merchant, so the sender/issuer and the masked A/c number are shown.
 */
const entryTitle = (entry: SmsInboxEntry): string => {
  const p = entry.parsed;
  if (p.kind === 'balance') {
    return `${p.issuer ?? 'Bank'}${p.accountLast4 ? ` •••• ${p.accountLast4}` : ''}`;
  }
  return p.merchant ?? p.issuer ?? 'Bank message';
};

export default function CardSmsInboxScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const smsInbox = useFinanceStore((s) => s.smsInbox);
  const otpQuestions = useFinanceStore((s) => s.otpQuestions);
  const cards = useFinanceStore((s) => s.cards);
  const accounts = useFinanceStore((s) => s.accounts);
  const receivables = useFinanceStore((s) => s.receivables);
  const smsKindHints = useFinanceStore((s) => s.smsKindHints);
  const learnSmsKind = useFinanceStore((s) => s.learnSmsKind);
  const applySmsEntry = useFinanceStore((s) => s.applySmsEntry);
  const undoSmsEntry = useFinanceStore((s) => s.undoSmsEntry);
  const answerOtpQuestion = useFinanceStore((s) => s.answerOtpQuestion);

  const supported = isSmsCaptureSupported();
  const [status, setStatus] = useState<SmsCaptureStatus>(EMPTY_STATUS);
  const [selected, setSelected] = useState<SmsInboxEntry | null>(null);
  const [kind, setKind] = useState<SheetKind>('spend');
  const [flagged, setFlagged] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  const [cardId, setCardId] = useState<string | undefined>(undefined);
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const [personName, setPersonName] = useState<string | undefined>(undefined);
  const [receivableId, setReceivableId] = useState<string | undefined>(undefined);
  const [now, setNow] = useState(Date.now());
  const { height: windowHeight } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  // Hard cap for the scrolling part of the sheet: even if a parent ever
  // measures unbounded, the header + list + footer always fit on screen and
  // the Save button can never be pushed off the bottom.
  const sheetListMax = Math.max(240, windowHeight - STATUS_BAR_TOP_INSET - 190);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const { events, otpAnswers } = await drainSmsCapture();
        if (events.length > 0 || otpAnswers.length > 0) {
          useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, user?.id);
        }
        const next = await getSmsCaptureStatus();
        if (alive) setStatus(next);
      })().catch(() => {});
      const tick = setInterval(() => setNow(Date.now()), 30_000);
      return () => { alive = false; clearInterval(tick); };
    }, [user?.id]),
  );

  const review = useMemo(
    () => [...smsInbox]
      .reverse()
      .filter((e) => e.parsed.kind !== 'otp' && (e.status === 'pending' || e.status === 'needs_review')),
    [smsInbox],
  );
  const history = useMemo(
    () => [...smsInbox]
      .reverse()
      .filter((e) => e.parsed.kind !== 'otp' && (e.status === 'applied' || e.status === 'ignored'))
      .slice(0, 40),
    [smsInbox],
  );
  const questions = useMemo(
    () => otpQuestions
      .filter((q) => q.status === 'open' || q.status === 'answered')
      .sort((a, b) => b.at - a.at),
    [otpQuestions],
  );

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
  const personEntries = useMemo(
    () => receivables.filter(
      (r) => r.type === 'lent' && r.personName === personName && r.amount - (r.paidAmount || 0) > 0,
    ),
    [receivables, personName],
  );

  const grantSms = async () => {
    const granted = await requestSmsPermission();
    setStatus(await getSmsCaptureStatus());
    if (!granted) {
      alert(
        'SMS permission was not granted. If the toggle is greyed out, allow restricted settings first: Settings → Apps → Meridian → ⋮ → Allow restricted settings.',
      );
    }
  };

  const openSheet = (entry: SmsInboxEntry) => {
    const p = entry.parsed;
    setSelected(entry);
    // The user's earlier correction for this template wins over the parser.
    setKind(suggestedSmsKind(p, useFinanceStore.getState().smsKindHints));
    setFlagged(false);
    // A balance alert carries the account balance, not a spend amount.
    const paise = p.kind === 'balance' ? (p.availableBalancePaise ?? p.amountPaise) : p.amountPaise;
    setAmountInput(paise != null ? String(paise / 100) : '');
    setMerchantInput(p.merchant ?? '');
    setCardId(findCardForSms(cards, p)?.id);
    setAccountId(findAccountForSms(accounts, p)?.id);
    setPersonName(undefined);
    setReceivableId(undefined);
  };

  /** A changed type is a correction: remember it for this message template. */
  const rememberKind = () => {
    if (!selected) return;
    if (kind === autoSmsKind(selected.parsed)) return;
    learnSmsKind(smsTemplateKey(selected.parsed.redactedBody), kind);
  };

  const saveSheet = () => {
    if (!selected) return;
    const amount = parseFloat(amountInput);
    if (isNaN(amount) || amount <= 0) {
      alert('Enter a valid amount');
      return;
    }
    const amountPaise = Math.round(amount * 100);

    if (kind === 'received') {
      const entry = receivables.find((r) => r.id === receivableId);
      if (!entry) {
        alert('Pick the person and the entry this amount settles');
        return;
      }
      const remaining = Math.max(0, entry.amount - (entry.paidAmount || 0));
      const apply = () => {
        rememberKind();
        applySmsEntry(selected.id, { receivableId: entry.id, amountPaise }, user?.id);
        setSelected(null);
      };
      if (amountPaise > remaining) {
        Alert.alert(
          'Excess amount',
          `${formatPaise(amountPaise - remaining)} is more than the ${formatPaise(remaining)} remaining. The extra is kept as advance credit for ${entry.personName}.`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Keep as credit', onPress: apply },
          ],
        );
        return;
      }
      apply();
      return;
    }

    if (kind === 'balance' && !accountId) {
      alert('Pick the bank account this balance belongs to');
      return;
    }
    rememberKind();
    applySmsEntry(selected.id, {
      kind,
      amountPaise,
      merchant: merchantInput.trim() || null,
      cardId: kind === 'balance' ? undefined : cardId,
      accountId: kind === 'balance' ? accountId : undefined,
    }, user?.id);
    setSelected(null);
  };

  const learnedKind = selected ? learnedSmsKind(selected.parsed, smsKindHints) : undefined;
  const kindOptions = selected ? smsKindOptions(selected.parsed, learnedKind) : [];

  return (
    <Screen bottomInset={40}>
      <Rise index={0}>
        <View style={styles.appBar}>
          <PressScale onPress={() => navigation.goBack()} scale={0.9} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={19} color={mc.text} />
          </PressScale>
          <Text style={styles.logoText}>Auto-capture</Text>
          <View style={styles.appBarSpacer} />
        </View>
      </Rise>

      <Rise index={1}>
        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{review.length}</Text>
              <Text style={styles.summaryLabel}>TO REVIEW</Text>
            </View>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{questions.filter((q) => q.status === 'open').length}</Text>
              <Text style={styles.summaryLabel}>OTP CHECKS</Text>
            </View>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{smsInbox.filter((e) => e.status === 'applied').length}</Text>
              <Text style={styles.summaryLabel}>APPLIED</Text>
            </View>
          </View>
          <Text style={styles.privacyText}>
            Bank messages are read on this phone. OTP codes, CVV, PIN, expiry and full
            card numbers are dropped before anything is stored.
          </Text>
        </Card>
      </Rise>

      {supported ? (
        <Rise index={2}>
          <Card pad={false} style={styles.setupCard}>
            <View style={styles.permRow}>
              <Ionicons
                name={status.smsPermission ? 'checkmark-circle' : 'ellipse-outline'}
                size={17}
                color={status.smsPermission ? mc.mint : mc.textFaint}
              />
              <Text style={styles.permText}>SMS access</Text>
              {status.smsPermission ? (
                <Text style={styles.permOk}>On</Text>
              ) : (
                <PressScale style={styles.permBtn} onPress={grantSms}>
                  <Text style={styles.permBtnText}>Grant</Text>
                </PressScale>
              )}
            </View>
            <View style={[styles.permRow, styles.permDivider]}>
              <Ionicons
                name={status.notificationAccess ? 'checkmark-circle' : 'ellipse-outline'}
                size={17}
                color={status.notificationAccess ? mc.mint : mc.textFaint}
              />
              <Text style={styles.permText}>Notification access</Text>
              {status.notificationAccess ? (
                <Text style={styles.permOk}>On</Text>
              ) : (
                <PressScale style={styles.permBtn} onPress={openNotificationAccessSettings}>
                  <Text style={styles.permBtnText}>Enable</Text>
                </PressScale>
              )}
            </View>
            <Text style={styles.setupHint}>
              If a toggle is greyed out: Settings → Apps → Meridian → ⋮ → Allow restricted settings.
              Install the APK with adb if Play Protect blocks it.
            </Text>
          </Card>
        </Rise>
      ) : (
        <Rise index={2}>
          <Card>
            <Text style={styles.emptyText}>
              Bank SMS capture runs on Android. On other platforms use statement import.
            </Text>
          </Card>
        </Rise>
      )}

      {questions.length > 0 && (
        <Rise index={3}>
          <Label style={styles.sectionTitle}>CONFIRM PAYMENTS</Label>
          {questions.map((q) => {
            const askable = q.status === 'answered' || now - q.at >= OTP_ASK_AFTER_MS;
            return (
              <Card key={q.id} tone="amber" style={styles.otpCard}>
                <View style={styles.otpHeader}>
                  <Ionicons name="key-outline" size={15} color={mc.amber} />
                  <Text style={styles.otpTitle} numberOfLines={1}>
                    {q.issuer ?? 'Card'}{q.cardLast4 ? ` •••• ${q.cardLast4}` : ''}
                  </Text>
                  <Text style={styles.otpTime}>{formatWhen(q.at)}</Text>
                </View>
                {q.status === 'answered' ? (
                  <Text style={styles.otpSub}>
                    Payment confirmed. Tap the new row below to enter its amount.
                  </Text>
                ) : askable ? (
                  <>
                    <Text style={styles.otpSub}>
                      An OTP was used but no payment message arrived. Did the payment go through?
                    </Text>
                    <View style={styles.otpButtons}>
                      <PressScale style={styles.otpYes} onPress={() => answerOtpQuestion(q.id, 'yes')}>
                        <Text style={styles.otpYesText}>Yes, it went through</Text>
                      </PressScale>
                      <PressScale style={styles.otpNo} onPress={() => answerOtpQuestion(q.id, 'no')}>
                        <Text style={styles.otpNoText}>No, it failed</Text>
                      </PressScale>
                    </View>
                  </>
                ) : (
                  <Text style={styles.otpSub}>OTP seen. Waiting for the card's transaction alert…</Text>
                )}
              </Card>
            );
          })}
        </Rise>
      )}

      <Rise index={4}>
        <Label style={styles.sectionTitle}>TO REVIEW</Label>
        {review.length === 0 ? (
          <Card>
            <Text style={styles.emptyText}>Nothing waiting. New bank messages appear here.</Text>
          </Card>
        ) : (
          review.map((entry) => (
            <PressScale key={entry.id} onPress={() => openSheet(entry)} scale={0.99} style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: `${kindColor(entry)}1A` }]}>
                <Ionicons name={kindIcon(entry)} size={17} color={kindColor(entry)} />
              </View>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {entryTitle(entry)}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {[
                    entry.parsed.accountLast4
                      ? `A/c •••• ${entry.parsed.accountLast4}`
                      : entry.parsed.cardLast4
                        ? `•••• ${entry.parsed.cardLast4}`
                        : null,
                    formatWhen(entry.parsed.receivedAt),
                    entry.note ?? null,
                  ].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={styles.rowRight}>
                {entry.parsed.kind === 'balance'
                  ? entry.parsed.availableBalancePaise != null && (
                      <Text style={styles.rowAmount}>{formatPaise(entry.parsed.availableBalancePaise)}</Text>
                    )
                  : entry.parsed.amountPaise != null && (
                      <Text style={styles.rowAmount}>{formatPaise(entry.parsed.amountPaise)}</Text>
                    )}
                <Text style={styles.rowStatus}>
                  {entry.parsed.kind === 'balance'
                    ? 'Balance'
                    : entry.status === 'needs_review'
                      ? 'Needs details'
                      : 'Confirm'}
                </Text>
              </View>
            </PressScale>
          ))
        )}
      </Rise>

      {history.length > 0 && (
        <Rise index={5}>
          <Label style={styles.sectionTitle}>RECENT</Label>
          {history.map((entry) => (
            <View key={entry.id} style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: `${kindColor(entry)}1A` }]}>
                <Ionicons name={kindIcon(entry)} size={17} color={kindColor(entry)} />
              </View>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {entryTitle(entry)}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {[
                    entry.parsed.accountLast4 ? `A/c •••• ${entry.parsed.accountLast4}` : null,
                    entry.parsed.cardLast4 ? `•••• ${entry.parsed.cardLast4}` : null,
                    formatWhen(entry.parsed.receivedAt),
                  ].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={styles.rowRight}>
                <Chip
                  size="sm"
                  color={entry.status === 'applied' ? mc.mint : mc.textFaint}
                >
                  {entry.status === 'applied' ? 'Applied' : entry.note ?? 'Ignored'}
                </Chip>
                {entry.status === 'applied' && (
                  <PressScale onPress={() => undoSmsEntry(entry.id, user?.id)}>
                    <Text style={styles.undoText}>Undo</Text>
                  </PressScale>
                )}
              </View>
            </View>
          ))}
        </Rise>
      )}

      <Modal
        visible={!!selected}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSelected(null)}
      >
        <View style={[styles.sheetOverlay, { paddingTop: STATUS_BAR_TOP_INSET }]}>
          <KeyboardAvoidingView
            style={styles.sheetFlex}
            behavior={Platform.OS === 'android' ? 'height' : 'padding'}
          >
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Confirm message</Text>
              <PressScale
                onPress={() => setSelected(null)}
                scale={0.9}
                style={styles.sheetClose}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={22} color={mc.text} />
              </PressScale>
            </View>

            <ScrollView
              style={[styles.sheetScroll, { maxHeight: sheetListMax }]}
              contentContainerStyle={styles.sheetBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* The full message, unclipped and readable */}
              <View style={styles.messageCard}>
                <View style={styles.messageMeta}>
                  <Ionicons
                    name={selected ? kindIcon(selected) : 'mail-outline'}
                    size={14}
                    color={mc.textDim}
                  />
                  <Text style={styles.messageMetaText} numberOfLines={1}>
                    {[selected?.parsed.issuer, selected?.parsed.sender].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={styles.messageMetaText}>
                    {selected ? formatWhen(selected.parsed.receivedAt) : ''}
                  </Text>
                </View>
                <Text style={styles.messageText} selectable>
                  {selected?.parsed.redactedBody}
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

              <Text style={styles.sheetLabel}>TYPE</Text>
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
                  ? 'ACCOUNT BALANCE (₹)'
                  : kind === 'received'
                    ? 'AMOUNT RECEIVED (₹)'
                    : 'AMOUNT (₹)'}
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
                  <Text style={styles.sheetLabel}>PERSON</Text>
                  {lentPeople.length === 0 ? (
                    <Text style={styles.sheetHint}>
                      No lent money outstanding. Add an entry under Finance → Lent / borrowed.
                    </Text>
                  ) : (
                    <View style={styles.cardChips}>
                      {lentPeople.map((p) => (
                        <PressScale
                          key={p.name}
                          onPress={() => {
                            setPersonName(p.name);
                            // One open entry → no second choice to make.
                            const open = receivables.filter(
                              (r) => r.type === 'lent' && r.personName === p.name &&
                                r.amount - (r.paidAmount || 0) > 0,
                            );
                            setReceivableId(open.length === 1 ? open[0].id : undefined);
                          }}
                          style={[styles.cardChip, personName === p.name && styles.cardChipActive]}
                        >
                          <Text
                            style={[styles.cardChipText, personName === p.name && styles.cardChipTextActive]}
                            numberOfLines={1}
                          >
                            {p.name} · {formatPaise(p.remaining)}
                          </Text>
                        </PressScale>
                      ))}
                    </View>
                  )}

                  {personName ? (
                    <>
                      <Text style={styles.sheetLabel}>SETTLE</Text>
                      {personEntries.map((r) => {
                        const remaining = r.amount - (r.paidAmount || 0);
                        const active = receivableId === r.id;
                        return (
                          <PressScale
                            key={r.id}
                            onPress={() => setReceivableId(r.id)}
                            style={[styles.settleRow, active && styles.settleRowActive]}
                          >
                            <View style={styles.settleMain}>
                              <Text style={styles.settleTitle} numberOfLines={1}>
                                {r.note?.trim() || 'Lent entry'}
                              </Text>
                              <Text style={styles.settleSub}>Remaining {formatPaise(remaining)}</Text>
                            </View>
                            {active ? <Text style={styles.settleCheck}>✓</Text> : null}
                          </PressScale>
                        );
                      })}
                    </>
                  ) : null}
                </>
              ) : kind === 'balance' ? (
                <>
                  <Text style={styles.sheetLabel}>BANK ACCOUNT</Text>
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
                  <Text style={styles.sheetHint}>
                    Sets that account's balance to the amount above (it replaces the old balance, it does not add to it).
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.sheetLabel}>MERCHANT</Text>
                  <TextInput
                    style={styles.sheetInput}
                    value={merchantInput}
                    onChangeText={setMerchantInput}
                    placeholder="Merchant"
                    placeholderTextColor={mc.textGhost}
                  />

                  <Text style={styles.sheetLabel}>CARD</Text>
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
            </ScrollView>

            <View style={[styles.sheetButtons, { paddingBottom: 18 + (insets?.bottom ?? 0) }]}>
              <PressScale style={[styles.sheetBtn, styles.sheetBtnCancel]} onPress={() => setSelected(null)}>
                <Text style={styles.sheetBtnCancelText}>Cancel</Text>
              </PressScale>
              <PressScale style={[styles.sheetBtn, styles.sheetBtnSave]} onPress={saveSheet}>
                <Text style={styles.sheetBtnSaveText}>{kind === 'received' ? 'Settle' : 'Save'}</Text>
              </PressScale>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </Screen>
  );
}
