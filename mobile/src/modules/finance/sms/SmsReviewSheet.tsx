/**
 * SmsReviewSheet — the confirm/edit sheet for one captured bank message.
 *
 * Extracted from CardSmsInboxScreen so the same review can happen from the
 * Smart Capturing hub without bouncing to the inbox first. It owns its form
 * state, the learning of corrected types/card mappings, and the apply/ignore
 * actions; the host only decides which entry is open.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { extractVpa } from './cardSms';
import { EXPENSE_CATEGORIES, rankCategoriesByUsage } from '../../../shared/categoryMap';
import CategoryIcon from '../../../shared/CategoryIcon';
import { detectCategoryFor } from '../categoryLearning';
import { resolveSplit } from './splitShares';
import {
  findAccountForSms,
  findCardForSms,
  useFinanceStore,
  receivablePersonKey,
  applyPercentDiscountPaise,
  type SmsInboxEntry,
} from '../store';
import { clearSmsCaptureNotifications } from '../../../services/smsCapture';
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

/** The category chip label: the grid is narrow, the saved name is not shortened. */
function shortCategory(name: string): string {
  return name
    .replace(' & Dining', '')
    .replace(' & Recharge', '')
    .replace(' & Wellness', '')
    .replace(' Investment', '')
    .replace('Professional Service', 'Services');
}

export default function SmsReviewSheet({ entry, onClose }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<FinanceStackParamList>>();
  const { user } = useAuth();
  const insets = useContext(SafeAreaInsetsContext);

  const cards = useFinanceStore((s) => s.cards);
  const accounts = useFinanceStore((s) => s.accounts);
  const wallets = useFinanceStore((s) => s.wallets);
  const receivables = useFinanceStore((s) => s.receivables);
  const transactions = useFinanceStore((s) => s.transactions);
  const smsKindHints = useFinanceStore((s) => s.smsKindHints);
  const learnSmsKind = useFinanceStore((s) => s.learnSmsKind);
  const rememberSmsCard = useFinanceStore((s) => s.rememberSmsCard);
  const learnSmsMerchant = useFinanceStore((s) => s.learnSmsMerchant);
  const applySmsEntry = useFinanceStore((s) => s.applySmsEntry);
  const applySmsSplit = useFinanceStore((s) => s.applySmsSplit);
  const ignoreSmsEntry = useFinanceStore((s) => s.ignoreSmsEntry);
  const reopenSmsEntry = useFinanceStore((s) => s.reopenSmsEntry);
  const undoSmsEntry = useFinanceStore((s) => s.undoSmsEntry);

  const [kind, setKind] = useState<SheetKind>('spend');
  const [flagged, setFlagged] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  /** The category picked by hand; ignored while the merchant keeps changing. */
  const [categoryPicked, setCategoryPicked] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | undefined>(undefined);
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const [walletId, setWalletId] = useState<string | undefined>(undefined);
  const [personName, setPersonName] = useState<string | undefined>(undefined);
  /** The credit is a refund / cashback, not money from a person. */
  const [notFromList, setNotFromList] = useState(false);
  /** The expense was paid for someone else: record a lent entry too. */
  const [forSomeone, setForSomeone] = useState(false);
  /** People sharing this spend, each with their part as ₹ text. */
  const [splitPeople, setSplitPeople] = useState<
    Array<{
      name: string;
      amountInput: string;
      /** The "owes ₹" field is shown; otherwise the whole amount is theirs. */
      hasShare?: boolean;
      /** Top up this existing entry instead of creating one. */
      receivableId?: string;
      /** The exact discount applied to the share. */
      cashbackPaise?: number;
    }>
  >([]);
  /** The person card that is expanded (one at a time). */
  const [splitOpen, setSplitOpen] = useState<string | null>(null);
  /** The quick amount for the + / − buttons and the custom discount row. */
  const [quickAmount, setQuickAmount] = useState('');
  const [customPctVisible, setCustomPctVisible] = useState(false);
  const [customPct, setCustomPct] = useState('');
  /** The long bank message is collapsed to its first lines by default. */
  const [messageOpen, setMessageOpen] = useState(false);
  /** Which source list is showing: card, bank account or wallet. */
  const [sourceMode, setSourceMode] = useState<'card' | 'bank' | 'wallet'>('card');
  /** The category grid shows the top 8 until "More" is tapped. */
  const [allCategories, setAllCategories] = useState(false);
  /** Record it on the card only, without a new expense transaction. */
  const [cardOnly, setCardOnly] = useState(false);
  /** The name the split entries carry ("what is this for Apparao?"). */
  const [splitTitle, setSplitTitle] = useState('');
  /** Why the last Save did nothing; hidden again once the form changes. */
  const [sheetError, setSheetError] = useState<{ text: string; at: string } | null>(null);

  // Hard cap for the scrolling part of the sheet: the Save button can never
  // be pushed off the bottom.

  // The category: re-detected from the merchant on every edit, unless the user
  // tapped one by hand.
  const detectedCategory = entry
    ? detectCategoryFor(merchantInput.trim(), extractVpa(entry.parsed.redactedBody), transactions)
    : '';
  const category = categoryPicked ?? detectedCategory;
  // A shared spend: the people's parts are lent entries, mine is the expense.
  // Blank amount fields split the amount evenly between the picked people.
  const amountPaiseNow = Math.round((parseFloat(amountInput) || 0) * 100);
  const split = resolveSplit(
    amountPaiseNow,
    splitPeople.map((p) => ({ person: p.name, amountInput: p.amountInput })),
  );
  const mySharePaise = split.mySharePaise;
  const otherSharePaise = split.shares.reduce((sum, s) => sum + s.amountPaise, 0);

  /** Form value at open: Save with no change keeps the previous action. */
  const baselineRef = useRef<string | null>(null);
  const signature = (v: {
    kind: SheetKind;
    amountInput: string;
    merchantInput: string;
    category: string;
    cardId?: string;
    accountId?: string;
    walletId?: string;
    personName?: string;
    notFromList: boolean;
    forSomeone: boolean;
    splitPeople: Array<{ name: string; amountInput: string }>;
    flagged: boolean;
  }) =>
    JSON.stringify([
      v.kind, v.amountInput, v.merchantInput, v.category, v.cardId ?? '', v.accountId ?? '',
      v.walletId ?? '', v.personName ?? '', v.notFromList, v.forSomeone,
      v.splitPeople.map((p) => `${p.name}:${p.amountInput}`).join('|'), v.flagged,
    ]);
  const currentSignature = signature({
    kind, amountInput, merchantInput, category, cardId, accountId, walletId, personName,
    notFromList, forSomeone, splitPeople, flagged,
  });
  // The error belongs to the form as it was when Save failed: any change
  // (a picked chip, a typed merchant) clears it without extra handlers.
  const visibleError = sheetError && sheetError.at === currentSignature ? sheetError.text : null;

  // Load the entry into the form. Store getters are read from getState so a
  // store update while the sheet is open can't wipe what the user typed.
  useEffect(() => {
    if (!entry) return;
    const p = entry.parsed;
    const st = useFinanceStore.getState();
    // The user's earlier correction for this template wins over the parser.
    const nextKind = suggestedSmsKind(p, st.smsKindHints);
    // A balance alert carries the account balance, not a spend amount.
    const paise = p.kind === 'balance' ? (p.availableBalancePaise ?? p.amountPaise) : p.amountPaise;
    const nextAmount = paise != null ? String(paise / 100) : '';
    const nextMerchant = applySmsMerchantHint(p, st.smsMerchantHints).merchant ?? '';
    const autoCard = findCardForSms(st.cards, p);
    // No digits in the message → reuse the card picked last time for this bank.
    // The hint may point at a card that was deleted since: a preselected id
    // with no chip would pass the save guard and then match nothing.
    const hintedCard = st.smsCardHints[p.bankKey ?? p.issuer ?? p.sender];
    // A balance alert targets an account or wallet: never a hidden card.
    const nextCardId =
      nextKind === 'balance' ? undefined : autoCard?.id ?? st.cards.find((c) => c.id === hintedCard)?.id;
    // An A/c balance alert is matched to its bank account. A CARD spend must
    // never preselect the same bank's account (an SBI Card message used to
    // pick the SBI Bank account and deduct the amount from both).
    const matchedAccount = findAccountForSms(st.accounts, p)?.id;
    const mentionsCard = Boolean(p.cardLast4) || /credit\s+card|debit\s+card|card\s+(?:ending|no|xx)/i.test(p.redactedBody);
    const nextAccountId =
      nextKind === 'balance'
        ? matchedAccount
        : !mentionsCard &&
            (nextKind === 'spend' || nextKind === 'payment') &&
            !nextCardId &&
            p.kind !== 'credit'
          ? matchedAccount
          : undefined;
    // A wallet balance alert (HP Pay, Amazon Pay) targets the wallet, not a bank.
    const walletFor = (body: string) =>
      st.wallets.find(
        (w) =>
          (/HP\s*PAY|HPCL/i.test(body) && (w.id === 'hp_pay' || /HP\s*Pay/i.test(w.name))) ||
          (/Amazon\s*Pay/i.test(body) && (w.id === 'amazon_pay' || /Amazon\s*Pay/i.test(w.name))),
      )?.id;
    const nextWalletId = p.kind === 'balance' ? walletFor(p.redactedBody) : undefined;
    setKind(nextKind);
    setFlagged(false);
    setAmountInput(nextAmount);
    setMerchantInput(nextMerchant);
    setCategoryPicked(null);
    setCardId(nextCardId);
    setAccountId(nextAccountId);
    setWalletId(nextWalletId);
    setPersonName(undefined);
    setNotFromList(false);
    setForSomeone(false);
    setSplitPeople([]);
    setMessageOpen(false);
    setSheetError(null);
    setAllCategories(false);
    setCardOnly(false);
    setSplitTitle('');
    setSourceMode(
      nextCardId ? 'card' : nextAccountId ? 'bank' : nextWalletId ? 'wallet' : st.cards.length ? 'card' : 'bank',
    );
    baselineRef.current = signature({
      kind: nextKind, amountInput: nextAmount, merchantInput: nextMerchant,
      category: detectCategoryFor(nextMerchant.trim(), extractVpa(p.redactedBody), st.transactions),
      cardId: nextCardId, accountId: nextAccountId, walletId: nextWalletId,
      personName: undefined,
      notFromList: false, forSomeone: false, splitPeople: [], flagged: false,
    });
  }, [entry]);

  /**
   * Editing an already decided capture: the old action is reversed only when
   * a changed form is applied, never when the sheet merely opens or closes.
   */
  const prepareEdit = () => {
    if (!entry) return;
    if (entry.status === 'applied') undoSmsEntry(entry.id, user?.id);
    if (entry.status === 'applied' || entry.status === 'ignored') {
      reopenSmsEntry(entry.id, user?.id);
    }
  };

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

  // Everyone you could have paid for: only people who already have lent or
  // borrowed entries (the People list alone is not a debt).
  const friendNames = useMemo(() => {
    const names = new Set<string>();
    for (const r of receivables) {
      if (r.personName.trim()) names.add(r.personName.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [receivables]);

  // The category chips: the detected one first, then the ones used most.
  const categoryOptions = useMemo(() => {
    if (!entry) return [] as string[];
    const ranked = rankCategoriesByUsage(EXPENSE_CATEGORIES, transactions, 'expense').map(
      (c) => c.name,
    );
    const out: string[] = [];
    for (const name of [detectedCategory, ...ranked, 'Others']) {
      if (!name || out.includes(name)) continue;
      out.push(name);
    }
    // The whole list is reachable: the eight most likely first, the rest
    // behind "More".
    return allCategories ? out : out.slice(0, 8);
  }, [entry, detectedCategory, transactions, allCategories]);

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

  /** Change one picked person's split row. */
  const patchSplitRow = (
    name: string,
    patch: Partial<{
      amountInput: string;
      hasShare: boolean;
      receivableId?: string;
      cashbackPaise?: number;
    }>,
  ) =>
    setSplitPeople((rows) => rows.map((r) => (r.name === name ? { ...r, ...patch } : r)));

  /** + / − : apply the quick amount to the person's share. */
  const nudgeShare = (name: string, sign: 1 | -1) => {
    const quick = Math.round((parseFloat(quickAmount) || 0) * 100);
    if (quick <= 0) return;
    setSplitPeople((rows) =>
      rows.map((r) => {
        if (r.name !== name) return r;
        const base = Math.round((parseFloat(r.amountInput) || 0) * 100);
        const next = sign > 0 ? base + quick : Math.max(0, base - quick);
        return { ...r, amountInput: (next / 100).toString() };
      }),
    );
    setQuickAmount('');
  };

  /** −% : deduct a percentage and keep the exact deducted paise as cashback. */
  const discountShare = (name: string, pct: number) => {
    setSplitPeople((rows) =>
      rows.map((r) => {
        if (r.name !== name) return r;
        const base = Math.round((parseFloat(r.amountInput) || 0) * 100);
        if (base <= 0) return r;
        const discounted = applyPercentDiscountPaise(base, pct);
        return {
          ...r,
          amountInput: (discounted.amountPaise / 100).toString(),
          cashbackPaise: (r.cashbackPaise || 0) + discounted.deductedPaise,
        };
      }),
    );
  };

  /** Show a validation reason above the actions; the sheet stays open. */
  const fail = (text: string) => {
    setSheetError({ text, at: currentSignature });
  };

  /** Close only when the store actually recorded the decision. */
  const applied = (result: { ok: boolean; reason?: string }) => {
    if (!result.ok) {
      fail(result.reason ?? 'Could not save this message.');
      return;
    }
    // The message is decided: its capture notice has nothing left to say.
    clearSmsCaptureNotifications();
    onClose();
  };

  /** Put the message aside: undo an applied one first, ignore a fresh one. */
  const ignoreAndClose = () => {
    if (!entry) return;
    if (entry.status === 'applied') undoSmsEntry(entry.id, user?.id);
    else if (entry.status !== 'ignored') ignoreSmsEntry(entry.id);
    clearSmsCaptureNotifications();
    onClose();
  };

  const saveSheet = () => {
    if (!entry) return;
    // Re-opened applied/ignored capture: saving an untouched form is a close,
    // not a new decision.
    const decided = entry.status === 'applied' || entry.status === 'ignored';
    if (decided && currentSignature === baselineRef.current) {
      onClose();
      return;
    }
    const amount = parseFloat(amountInput);
    if (isNaN(amount) || amount <= 0) {
      fail('Enter a valid amount');
      return;
    }
    const amountPaise = Math.round(amount * 100);

    if (kind === 'received') {
      if (notFromList) {
        if (!accountId) {
          fail('Pick the bank account this amount went to');
          return;
        }
        rememberKind();
        prepareEdit();
        applied(applySmsEntry(entry.id, { creditAccountId: accountId, amountPaise }, user?.id));
        return;
      }
      if (!personName) {
        fail('Pick the person this amount came from');
        return;
      }
      rememberKind();
      prepareEdit();
      // Settle the person, not one entry: oldest due first, excess kept as
      // advance credit.
      applied(applySmsEntry(entry.id, { settlePerson: personName, amountPaise }, user?.id));
      return;
    }

    if (kind === 'balance' && !accountId && !walletId) {
      fail('Pick the bank account or wallet this balance belongs to');
      return;
    }
    if ((kind === 'spend' || kind === 'payment') && !cardId && !accountId && !walletId) {
      fail('Pick the card, bank account or wallet this was paid from');
      return;
    }
    if (kind === 'spend' && forSomeone && splitPeople.length === 0) {
      fail('Pick the person this was for');
      return;
    }

    // "For someone else": split the charge. My share is the expense (with a
    // category); each person's part is a lent entry named by the user.
    if (kind === 'spend' && forSomeone) {
      if (split.over) {
        fail('The shares add up to more than the amount');
        return;
      }
      const splitResult = applySmsSplit(
        entry.id,
        {
          title: splitTitle.trim() || merchantInput.trim(),
          amountPaise: amountPaiseNow,
          shares: split.shares.map((s) => {
            const row = splitPeople.find((r) => r.name === s.person);
            return {
              ...s,
              receivableId: row?.receivableId,
              cashbackPaise: row?.cashbackPaise,
            };
          }),
          category: mySharePaise > 0 ? category : undefined,
          cardId: activeSource === 'card' ? cardId : undefined,
          accountId: activeSource === 'bank' ? accountId : undefined,
          walletId: activeSource === 'wallet' ? walletId : undefined,
        },
        user?.id,
      );
      if (!splitResult.ok) {
        fail(splitResult.reason ?? 'Could not save this message.');
        return;
      }
      clearSmsCaptureNotifications();
      onClose();
      return;
    }
    rememberKind();
    prepareEdit();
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
    const result = applySmsEntry(entry.id, {
      kind,
      amountPaise,
      merchant: merchantInput.trim() || null,
      category: category || undefined,
      cardId: kind === 'balance' ? undefined : cardId,
      accountId: kind === 'balance' || !cardId ? accountId : undefined,
      walletId: walletId || undefined,
      // Only a CARD BILL PAYMENT can leave a bank account while charging the
      // card. A spend is either on the card or from the account, never both.
      payFromAccountId: kind === 'payment' && cardId ? accountId : undefined,
      // "Only update card": the card moves, no expense row is created.
      skipExpense: cardOnly || undefined,
    }, user?.id);
    if (!result.ok) {
      fail(result.reason ?? 'Could not save this message.');
      return;
    }
    clearSmsCaptureNotifications();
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
      // HP Pay carries no payee: the pump we use is the default station.
      station: merchantInput.trim() || entry.parsed.merchant || (hpFuel ? 'HPCL Kondapur' : undefined),
    });
    onClose();
  };

  // One source decision (card / bank / wallet) instead of three chip clouds.
  const sourceModes: Array<'card' | 'bank' | 'wallet'> = [];
  if (cards.length) sourceModes.push('card');
  if (accounts.length) sourceModes.push('bank');
  if (wallets.length) sourceModes.push('wallet');
  const activeSource = sourceModes.includes(sourceMode) ? sourceMode : sourceModes[0];

  /** Switching the source list clears the selections it hides. */
  const pickSourceMode = (mode: 'card' | 'bank' | 'wallet') => {
    setSourceMode(mode);
    if (mode !== 'card') setCardId(undefined);
    if (mode !== 'bank') setAccountId(undefined);
    if (mode !== 'wallet') setWalletId(undefined);
  };

  /** One selectable payment source (the design's card with a red dot). */
  const payCard = (
    key: string,
    title: string,
    sub: string,
    active: boolean,
    onPress: () => void,
    suggested = false,
  ) => (
    <PressScale
      key={key}
      onPress={onPress}
      scale={0.98}
      wrapStyle={local.payWrap}
      style={[local.pay, active && local.payActive]}
      accessibilityLabel={`${title} ${sub}`}
    >
      <Text style={local.payTitle} numberOfLines={1}>{title}</Text>
      <Text style={local.paySub} numberOfLines={1}>{sub}</Text>
      {suggested && !active ? <Text style={local.payHint}>Matches message</Text> : null}
    </PressScale>
  );

  /** The card the message itself names (only a hint, never applied alone). */
  const suggestedCardId = entry ? findCardForSms(cards, entry.parsed)?.id : undefined;

  const cardChips = cards.length === 0 ? (
    <Text style={styles.sheetHint}>No cards yet. Add one under Finance → Credit cards.</Text>
  ) : (
    <View style={local.payGrid}>
      {cards.map((c) =>
        payCard(
          c.id,
          c.name,
          `•••• ${c.endingWith}`,
          cardId === c.id,
          () => {
            setCardId(c.id);
            setWalletId(undefined);
            if (kind !== 'payment') setAccountId(undefined);
          },
          suggestedCardId === c.id,
        ),
      )}
    </View>
  );

  const accountChips = accounts.length === 0 ? (
    <Text style={styles.sheetHint}>No bank accounts yet. Add one under Finance → Bank accounts.</Text>
  ) : (
    <View style={local.payGrid}>
      {accounts.map((a) =>
        payCard(
          a.id,
          a.title,
          `₹${(a.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })} balance`,
          accountId === a.id && !cardId,
          () => {
            const next = accountId === a.id && !cardId ? undefined : a.id;
            setAccountId(next);
            if (next) {
              setCardId(undefined);
              setWalletId(undefined);
            }
          },
        ),
      )}
    </View>
  );

  const walletChips = wallets.length === 0 ? (
    <Text style={styles.sheetHint}>No wallets yet.</Text>
  ) : (
    <View style={local.payGrid}>
      {wallets.map((w) =>
        payCard(
          w.id,
          w.name,
          `₹${(w.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
          walletId === w.id,
          () => {
            const next = walletId === w.id ? undefined : w.id;
            setWalletId(next);
            if (next) {
              setCardId(undefined);
              setAccountId(undefined);
            }
          },
        ),
      )}
    </View>
  );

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
            <Text style={styles.sheetTitle}>Review</Text>
            <View style={local.headerActions}>
              <PressScale
                onPress={ignoreAndClose}
                scale={0.95}
                style={local.headerIgnore}
                accessibilityLabel="Ignore this message"
              >
                <Text style={local.headerIgnoreText}>Ignore</Text>
              </PressScale>
              <PressScale
                onPress={onClose}
                scale={0.9}
                style={styles.sheetClose}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={22} color={mc.text} />
              </PressScale>
            </View>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheetBody, { paddingBottom: 28 + (insets?.bottom ?? 0) }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* The message: a compact source card, two lines until expanded */}
            <PressScale
              onPress={() => setMessageOpen((v) => !v)}
              scale={0.99}
              style={local.srcCard}
              accessibilityLabel={messageOpen ? 'Show less of the message' : 'Show the full message'}
            >
              <View style={local.srcIcon}>
                <Ionicons name={entry ? kindIcon(entry) : 'mail-outline'} size={18} color={mc.redSoft} />
              </View>
              <View style={local.srcBody}>
                <Text style={local.srcMeta} numberOfLines={1}>
                  {[
                    entry?.parsed.issuer ?? entry?.parsed.sender,
                    entry ? formatWhen(entry.parsed.receivedAt) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text style={local.srcText} numberOfLines={messageOpen ? undefined : 2} selectable>
                  {entry?.parsed.redactedBody}
                </Text>
              </View>
              <Ionicons
                name={messageOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={mc.textDim}
                style={local.srcChev}
              />
            </PressScale>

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
            <View style={local.segment}>
              {kindOptions.map((k) => {
                const active = kind === k;
                return (
                  <PressScale
                    key={k}
                    onPress={() => {
                      setKind(k);
                      // A balance alert targets an account or wallet only.
                      if (k === 'balance') setCardId(undefined);
                      // A balance alert's amount is the reported balance, and a
                      // wallet message targets that wallet.
                      if (k === 'balance' && entry?.parsed.availableBalancePaise != null) {
                        setAmountInput(String(entry.parsed.availableBalancePaise / 100));
                        if (!walletId && !accountId) {
                          const body = entry.parsed.redactedBody;
                          const hp = /HP\s*PAY|HPCL/i.test(body)
                            ? wallets.find((w) => w.id === 'hp_pay' || /HP\s*Pay/i.test(w.name))
                            : /Amazon\s*Pay/i.test(body)
                              ? wallets.find((w) => w.id === 'amazon_pay' || /Amazon\s*Pay/i.test(w.name))
                              : undefined;
                          if (hp) {
                            setWalletId(hp.id);
                            setSourceMode('wallet');
                          }
                        }
                      }
                    }}
                    scale={0.97}
                    wrapStyle={local.segmentItemWrap}
                    style={[local.segmentItem, active && local.segmentItemActive]}
                    accessibilityRole="radio"
                    accessibilityLabel={sheetKindLabel(k)}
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
                      size={14}
                      color={active ? '#FFFFFF' : mc.textDim}
                    />
                    <Text style={[local.segmentText, active && local.segmentTextActive]}>
                      {sheetKindLabel(k)}
                    </Text>
                  </PressScale>
                );
              })}
            </View>

            <View style={local.amountHero}>
              <Text style={local.amountLabel}>
                {kind === 'balance' ? 'Account balance' : kind === 'received' ? 'Amount received' : 'Amount'}
              </Text>
              <View style={local.amountRow}>
                <Text style={local.amountRupee}>₹</Text>
                <TextInput
                  style={local.amountInput}
                  value={amountInput}
                  onChangeText={(t) => setAmountInput(sanitizeMoneyInput(t))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={mc.textGhost}
                  maxLength={12}
                  accessibilityLabel="Amount in rupees"
                />
              </View>
              {entry?.parsed.amountPaise != null || entry?.parsed.availableBalancePaise != null ? (
                <View style={local.amountHint}>
                  <View style={local.amountHintDot} />
                  <Text style={local.amountHintText}>Read from message</Text>
                </View>
              ) : null}
            </View>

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
                {accountChips}
                {wallets.length > 0 ? (
                  <>
                    <Text style={styles.sheetLabel}>Wallet</Text>
                    {walletChips}
                  </>
                ) : null}
              </>
            ) : (
              <>
                {/* A card bill payment moves the card, it is not a new
                    expense: no merchant and no category to ask for. A spend
                    tagged to someone else only asks when I keep a share. */}
                {kind === 'spend' && !cardOnly && !forSomeone ? (
                  <>
                    <Text style={styles.sheetLabel}>Merchant</Text>
                    <TextInput
                      style={styles.sheetInput}
                      value={merchantInput}
                      onChangeText={(t) => {
                        setMerchantInput(t);
                        // The merchant changed: the detection follows it again.
                        setCategoryPicked(null);
                      }}
                      placeholder="Merchant"
                      placeholderTextColor={mc.textGhost}
                    />

                    <Text style={styles.sheetLabel}>Category</Text>
                    <View style={local.chipGrid}>
                      {categoryOptions.map((name) => {
                        const active = name === category;
                        return (
                          <PressScale
                            key={name}
                            onPress={() => setCategoryPicked(name)}
                            scale={0.95}
                            wrapStyle={local.gridChipWrap}
                            style={[local.gridChip, active && local.gridChipActive]}
                            accessibilityLabel={`Category ${name}`}
                          >
                            <CategoryIcon category={name} size={20} color={active ? mc.redSoft : mc.textDim} />
                            <Text
                              style={[local.gridChipText, active && local.gridChipTextActive]}
                              numberOfLines={1}
                            >
                              {shortCategory(name)}
                            </Text>
                          </PressScale>
                        );
                      })}
                      <PressScale
                        onPress={() => setAllCategories((v) => !v)}
                        scale={0.95}
                        wrapStyle={local.gridChipWrap}
                        style={local.gridChip}
                        accessibilityLabel={allCategories ? 'Show fewer categories' : 'Show all categories'}
                      >
                        <Ionicons
                          name={allCategories ? 'chevron-up' : 'ellipsis-horizontal'}
                          size={20}
                          color={mc.textDim}
                        />
                        <Text style={local.gridChipText}>{allCategories ? 'Less' : 'More'}</Text>
                      </PressScale>
                    </View>
                  </>
                ) : null}

                {hpFuel ? null : kind === 'payment' ? (
                  <>
                    <Text style={styles.sheetLabel}>Card charged</Text>
                    {cardChips}
                  </>
                ) : (
                  <>
                    <Text style={styles.sheetLabel}>Paid with</Text>
                    {sourceModes.length > 1 ? (
                      <View style={local.segment}>
                        {sourceModes.map((m) => {
                          const active = activeSource === m;
                          return (
                            <PressScale
                              key={m}
                              onPress={() => pickSourceMode(m)}
                              scale={0.97}
                              wrapStyle={local.segmentItemWrap}
                              style={[local.segmentItem, active && local.segmentItemActive]}
                              accessibilityRole="radio"
                              accessibilityLabel={m === 'card' ? 'Pay with card' : m === 'bank' ? 'Pay with bank account' : 'Pay with wallet'}
                            >
                              <Ionicons
                                name={m === 'card' ? 'card-outline' : m === 'bank' ? 'business-outline' : 'wallet-outline'}
                                size={14}
                                color={active ? '#FFFFFF' : mc.textDim}
                              />
                              <Text style={[local.segmentText, active && local.segmentTextActive]}>
                                {m === 'card' ? 'Card' : m === 'bank' ? 'Bank' : 'Wallet'}
                              </Text>
                            </PressScale>
                          );
                        })}
                      </View>
                    ) : null}
                    {activeSource === 'card' ? cardChips : activeSource === 'bank' ? accountChips : walletChips}
                    {activeSource === 'card' && !cardId && entry?.parsed.issuer ? (
                      <Text style={styles.sheetHint}>No saved card matched {entry.parsed.issuer}.</Text>
                    ) : null}
                  </>
                )}

                {cardId && !forSomeone ? (
                  <View style={styles.friendRow}>
                    <Text style={styles.friendLabel}>Only update card</Text>
                    <Toggle
                      value={cardOnly}
                      onChange={setCardOnly}
                      accessibilityLabel="Only update the card balance, do not add an expense"
                    />
                  </View>
                ) : null}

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
                          if (!v) {
                            setSplitPeople([]);
                            setSplitOpen(null);
                          }
                        }}
                        accessibilityLabel="This expense was for someone else"
                      />
                    </View>
                    {forSomeone ? (
                      <>
                        <Text style={styles.sheetLabel}>Split with</Text>
                        <View style={styles.peopleList}>
                          {friendNames.map((name) => {
                            const picked = splitPeople.some((p) => p.name === name);
                            return (
                              <PressScale
                                key={name}
                                onPress={() => {
                                  setSplitPeople((rows) =>
                                    picked
                                      ? rows.filter((r) => r.name !== name)
                                      : [...rows, { name, amountInput: '' }],
                                  );
                                  // Picking a person opens their entries card
                                  // (their existing lent/borrowed rows first).
                                  if (!picked) setSplitOpen(name);
                                  else if (splitOpen === name) setSplitOpen(null);
                                }}
                                style={[styles.personRow, picked && styles.personRowActive]}
                                accessibilityLabel={picked ? `Remove ${name}` : `Split with ${name}`}
                              >
                                <View style={[styles.personAvatar, picked && styles.personAvatarActive]}>
                                  <Text style={[styles.personInitial, picked && styles.personInitialActive]}>
                                    {name.trim().charAt(0).toUpperCase()}
                                  </Text>
                                </View>
                                <Text style={styles.personName} numberOfLines={1}>{name}</Text>
                                {picked ? (
                                  <Ionicons name="checkmark" size={16} color={mc.redSoft} />
                                ) : null}
                              </PressScale>
                            );
                          })}
                          <PressScale onPress={openNewPerson} style={styles.personRow}>
                            <View style={styles.personAvatar}>
                              <Ionicons name="add" size={16} color={mc.textDim} />
                            </View>
                            <Text style={styles.personName}>New person</Text>
                          </PressScale>
                        </View>

                        <Text style={styles.sheetLabel}>Name</Text>
                        <TextInput
                          style={styles.sheetInput}
                          value={splitTitle}
                          onChangeText={setSplitTitle}
                          placeholder={merchantInput.trim() || 'What was this for?'}
                          placeholderTextColor={mc.textGhost}
                        />

                        {splitPeople.map((row) => {
                          const entries = receivables.filter(
                            (r) =>
                              receivablePersonKey(r.personName) === receivablePersonKey(row.name) &&
                              r.amount - (r.paidAmount || 0) !== 0,
                          );
                          const target = row.receivableId
                            ? receivables.find((r) => r.id === row.receivableId)
                            : undefined;
                          const open = splitOpen === row.name;
                          const rowPaise = Math.round((parseFloat(row.amountInput) || 0) * 100);
                          return (
                            <View key={row.name} style={local.splitCard}>
                              <PressScale
                                onPress={() => setSplitOpen(open ? null : row.name)}
                                style={local.splitHead}
                                accessibilityLabel={`${row.name} split options`}
                              >
                                <View style={styles.personAvatar}>
                                  <Text style={styles.personInitial}>
                                    {row.name.trim().charAt(0).toUpperCase()}
                                  </Text>
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={styles.personName} numberOfLines={1}>{row.name}</Text>
                                  <Text style={local.splitSub} numberOfLines={1}>
                                    {target
                                      ? `Adding to ${target.note || 'entry'} · ${formatPaise(Math.max(0, target.amount - (target.paidAmount || 0)))}`
                                      : entries.length
                                        ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · new entry`
                                        : 'New entry'}
                                  </Text>
                                </View>
                                {rowPaise > 0 ? (
                                  <Text style={local.splitAmount}>{formatPaise(rowPaise)}</Text>
                                ) : null}
                                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={mc.textDim} />
                              </PressScale>

                              {open ? (
                                <View style={local.splitBody}>
                                  {entries.length ? (
                                    <>
                                      <Text style={local.splitCaption}>Their entries</Text>
                                      {entries.map((r) => {
                                        const active = row.receivableId === r.id;
                                        return (
                                          <PressScale
                                            key={r.id}
                                            onPress={() =>
                                              patchSplitRow(row.name, {
                                                receivableId: active ? undefined : r.id,
                                              })
                                            }
                                            style={[local.entryRow, active && local.entryRowActive]}
                                            accessibilityLabel={
                                              active ? 'Stop adding to this entry' : 'Add to this entry'
                                            }
                                          >
                                            <Text
                                              style={[
                                                local.entryType,
                                                { color: r.type === 'lent' ? mc.mint : mc.amber },
                                              ]}
                                            >
                                              {r.type === 'lent' ? 'LENT' : 'BORROWED'}
                                            </Text>
                                            <Text style={local.entryNote} numberOfLines={1}>
                                              {r.note || 'Entry'}
                                            </Text>
                                            <Text style={local.entryAmt}>
                                              {formatPaise(Math.max(0, r.amount - (r.paidAmount || 0)))}
                                            </Text>
                                            {active ? (
                                              <Ionicons name="checkmark" size={14} color={mc.redSoft} />
                                            ) : null}
                                          </PressScale>
                                        );
                                      })}
                                    </>
                                  ) : (
                                    <Text style={styles.sheetHint}>No entries yet - this creates one.</Text>
                                  )}

                                  <View style={styles.friendRow}>
                                    <Text style={styles.friendLabel}>Has a share</Text>
                                    <Toggle
                                      value={!!row.hasShare}
                                      onChange={(v) => patchSplitRow(row.name, { hasShare: v })}
                                      accessibilityLabel={`${row.name} has a share of this amount`}
                                    />
                                  </View>

                                  {row.hasShare ? (
                                    <>
                                      <TextInput
                                        style={styles.sheetInput}
                                        value={row.amountInput}
                                        onChangeText={(t) =>
                                          patchSplitRow(row.name, { amountInput: sanitizeMoneyInput(t) })
                                        }
                                        keyboardType="decimal-pad"
                                        placeholder="Their share (₹)"
                                        placeholderTextColor={mc.textGhost}
                                      />
                                      <View style={local.calcRow}>
                                        <TextInput
                                          style={[styles.sheetInput, local.calcQuick]}
                                          value={quickAmount}
                                          onChangeText={(t) => setQuickAmount(sanitizeMoneyInput(t))}
                                          keyboardType="decimal-pad"
                                          placeholder="Quick ₹"
                                          placeholderTextColor={mc.textGhost}
                                        />
                                        <PressScale
                                          onPress={() => nudgeShare(row.name, 1)}
                                          style={local.calcBtn}
                                          accessibilityLabel="Add the quick amount"
                                        >
                                          <Ionicons name="add" size={18} color={mc.mint} />
                                        </PressScale>
                                        <PressScale
                                          onPress={() => nudgeShare(row.name, -1)}
                                          style={local.calcBtn}
                                          accessibilityLabel="Subtract the quick amount"
                                        >
                                          <Ionicons name="remove" size={18} color={mc.redSoft} />
                                        </PressScale>
                                        <PressScale
                                          onPress={() => discountShare(row.name, 5)}
                                          style={local.calcBtn}
                                          accessibilityLabel="Deduct 5 percent as cashback"
                                        >
                                          <Text style={[local.calcBtnText, { color: mc.amber }]}>−5%</Text>
                                        </PressScale>
                                        <PressScale
                                          onPress={() => setCustomPctVisible((v) => !v)}
                                          style={[local.calcBtn, customPctVisible && local.calcBtnActive]}
                                          accessibilityLabel="Custom percentage"
                                        >
                                          <Text style={[local.calcBtnText, { color: mc.amber }]}>%</Text>
                                        </PressScale>
                                      </View>
                                      {customPctVisible ? (
                                        <View style={local.calcRow}>
                                          <TextInput
                                            style={[styles.sheetInput, local.calcQuick]}
                                            value={customPct}
                                            onChangeText={(t) => setCustomPct(t.replace(/[^0-9.]/g, ''))}
                                            keyboardType="decimal-pad"
                                            placeholder="%"
                                            placeholderTextColor={mc.textGhost}
                                          />
                                          <PressScale
                                            onPress={() => {
                                              const pct = parseFloat(customPct);
                                              if (isNaN(pct) || pct <= 0 || pct > 100) return;
                                              discountShare(row.name, pct);
                                              setCustomPct('');
                                              setCustomPctVisible(false);
                                            }}
                                            style={local.calcBtn}
                                            accessibilityLabel="Apply the custom percentage"
                                          >
                                            <Ionicons name="checkmark" size={18} color={mc.mint} />
                                          </PressScale>
                                        </View>
                                      ) : null}
                                      {row.cashbackPaise ? (
                                        <Text style={local.splitCashback}>
                                          Cashback {formatPaise(row.cashbackPaise)}
                                        </Text>
                                      ) : null}
                                    </>
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                        <View style={local.splitRow}>
                          <Text style={local.splitMe}>Me · {formatPaise(mySharePaise)}</Text>
                          <Text style={local.splitThem}>
                            {splitPeople.length === 0
                              ? 'No one picked'
                              : `${splitPeople.length === 1 ? splitPeople[0].name : `${splitPeople.length} people`} · ${formatPaise(otherSharePaise)}`}
                          </Text>
                        </View>
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </ScrollView>

          <View style={[local.footer, { paddingBottom: 14 + (insets?.bottom ?? 0) }]}>
            {visibleError ? (
              <View style={local.errorRow} accessibilityRole="alert">
                <Ionicons name="alert-circle-outline" size={14} color={mc.amber} />
                <Text style={local.errorText}>{visibleError}</Text>
              </View>
            ) : null}
            <PressScale style={local.saveBtn} onPress={hpFuel ? openFuelFill : saveSheet}>
              <Text style={local.saveText}>
                {hpFuel ? 'Log fuel fill' : kind === 'received' ? 'Settle' : 'Save'}
              </Text>
            </PressScale>
            <View style={local.secondaryRow}>
              <PressScale style={local.secBtn} onPress={ignoreAndClose}>
                <Text style={local.secGhostText}>Ignore</Text>
              </PressScale>
              <PressScale style={local.secBtn} onPress={onClose}>
                <Text style={local.secText}>Cancel</Text>
              </PressScale>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  // Header: Ignore next to the close, so it can never be cut off.
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIgnore: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: mc.raised,
  },
  headerIgnoreText: { fontSize: 13, fontWeight: '600', color: mc.textDim },
  // The message card: a compact source row, two lines until expanded.
  srcCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: mc.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: mc.line,
    padding: 14,
    marginTop: 4,
  },
  srcIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: mc.redDim,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  srcBody: { flex: 1, minWidth: 0, gap: 4 },
  srcMeta: { fontSize: 12, color: mc.textDim },
  srcText: { fontSize: 14, lineHeight: 20, color: mc.text },
  srcChev: { marginTop: 8 },

  // Type / source segmented control (solid red pill when active).
  segment: {
    flexDirection: 'row',
    backgroundColor: mc.raised,
    borderRadius: 999,
    padding: 4,
    gap: 3,
    marginTop: 8,
  },
  segmentItemWrap: { flex: 1 },
  segmentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
  },
  segmentItemActive: { backgroundColor: mc.red },
  segmentText: { fontSize: 13.5, fontWeight: '500', color: mc.textDim },
  segmentTextActive: { color: '#FFFFFF', fontWeight: '600' },

  // Amount hero: centered, oversized.
  amountHero: { alignItems: 'center', marginTop: 18, marginBottom: 4 },
  amountLabel: { fontSize: 13, color: mc.textDim },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  amountRupee: { fontSize: 32, fontWeight: '300', color: mc.textDim },
  amountInput: {
    minWidth: 90,
    maxWidth: 240,
    fontSize: 56,
    fontWeight: '600',
    letterSpacing: -2,
    color: mc.text,
    textAlign: 'center',
    padding: 0,
  },
  amountHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: mc.raised,
  },
  amountHintDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: mc.red },
  amountHintText: { fontSize: 12.5, color: mc.textDim },

  // Category grid: icon over a short label, four per row.
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 8 },
  gridChipWrap: { width: '23.4%', marginBottom: 8 },
  gridChip: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 20,
    backgroundColor: mc.raised,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  gridChipActive: { backgroundColor: mc.redDim, borderColor: mc.red },
  gridChipText: { fontSize: 11, color: mc.textDim },
  gridChipTextActive: { color: mc.redSoft, fontWeight: '600' },

  // Payment source cards: two per row.
  payGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  payWrap: { width: '48.6%' },
  pay: {
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: mc.raised,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  payActive: { backgroundColor: mc.redDim, borderColor: mc.red },
  payTitle: { fontSize: 14, fontWeight: '500', color: mc.text },
  paySub: { fontSize: 12.5, color: mc.textDim, letterSpacing: 0.5 },
  payHint: { fontSize: 11, color: mc.redSoft, marginTop: 4 },

  // Bottom bar: Save, then Ignore / Cancel.
  footer: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    backgroundColor: mc.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  saveBtn: {
    height: 54,
    borderRadius: 999,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  secondaryRow: { flexDirection: 'row', gap: 8 },
  secBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secText: { fontSize: 14.5, fontWeight: '500', color: mc.text },
  secGhostText: { fontSize: 14.5, fontWeight: '500', color: mc.textDim },

  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  errorText: { flex: 1, fontSize: 12, color: mc.amber },
  // The split line: what stays mine, what the person owes.
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 4,
  },
  splitMe: { fontSize: 11.5, color: mc.textDim, fontVariant: ['tabular-nums'] },
  splitThem: { fontSize: 11.5, fontWeight: '600', color: mc.redSoft, fontVariant: ['tabular-nums'] },
  // One picked person: a card that opens into their entries + share controls.
  splitCard: {
    backgroundColor: mc.raised,
    borderRadius: 18,
    padding: 10,
    gap: 8,
  },
  splitHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  splitSub: { fontSize: 11, color: mc.textDim, marginTop: 1 },
  splitAmount: { fontSize: 12.5, fontWeight: '700', color: mc.redSoft, fontVariant: ['tabular-nums'] },
  splitBody: { gap: 8, paddingTop: 4 },
  splitCaption: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: mc.textFaint,
    textTransform: 'uppercase',
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: mc.card,
  },
  entryRowActive: { borderWidth: 1, borderColor: mc.redSoft },
  entryType: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6, width: 62 },
  entryNote: { flex: 1, fontSize: 12, color: mc.text },
  entryAmt: { fontSize: 12, fontWeight: '600', color: mc.textDim, fontVariant: ['tabular-nums'] },
  calcRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  calcQuick: { flex: 1 },
  calcBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calcBtnActive: { borderWidth: 1, borderColor: mc.amber },
  calcBtnText: { fontSize: 12, fontWeight: '700' },
  splitCashback: { fontSize: 11, color: mc.amber, fontVariant: ['tabular-nums'] },
});
