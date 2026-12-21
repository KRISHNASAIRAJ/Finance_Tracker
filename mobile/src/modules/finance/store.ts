/**
 * FinanceStore — Zustand state + AsyncStorage persistence for finance entities
 * (transactions, credit cards, bank accounts, receivables, fixed expenses).
 */
import { create } from 'zustand';
import { persist, createJSONStorage, type PersistStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { listsEqual } from '../../services/reconcileList';
import { autoDetectCategory } from '../../shared/categoryMap';
import {
  extractVpa,
  parseCardSms,
  smsFingerprint,
  type ParsedCardSms,
  type RawCardSms,
} from './sms/cardSms';
import { applySmsMerchantHint, type SheetKind } from './sms/smsLearning';
import { asMilkDelivery, isSidsFarmDelivery, milkDeliveryDate, SIDS_FARM_MERCHANT } from './sms/milkDelivery';
import { isHpPayFuelPayment } from './sms/hpFuel';
import { smsIdentity } from './sms/smsIdentity';
import { learnedCategory, learnedCategoryFor } from './categoryLearning';
import {
  isTransactionOtp,
  makeOtpQuestion,
  otpMatchesEvent,
  type OtpAnswer,
  type OtpQuestion,
} from './sms/otpFollowUp';

/**
 * Effective bill total for a card. Supabase stores `bill_amount = 0` when no
 * statement has been generated yet, so `billAmount ?? balance` wrongly shows
 * ₹0 LEFT. Prefer a real bill, then the outstanding amount, then the balance.
 */
export function effectiveBillAmount(
  card: Pick<CreditCard, 'billAmount' | 'balance' | 'currentOutstanding'>,
): number {
  if ((card.billAmount ?? 0) > 0) return card.billAmount as number;
  if ((card.currentOutstanding ?? 0) > 0) return card.currentOutstanding as number;
  return card.balance ?? 0;
}

/**
 * The three numbers of the bill card, kept consistent with the (authoritative)
 * outstanding: a payment lowers the outstanding, so when the outstanding is
 * below the statement bill the difference IS what has been paid. The stored
 * paidAmount can lag behind (a bank payment alert updates the balance only),
 * which used to show ₹28,479 left next to a ₹30,004 outstanding.
 */
export function cardBillNumbers(
  card: Pick<CreditCard, 'billAmount' | 'balance' | 'currentOutstanding' | 'paidAmount'>,
): { bill: number; paid: number; left: number } {
  const outstanding = Math.max(0, card.balance ?? 0);
  const bill = effectiveBillAmount(card);
  const storedPaid = Math.max(0, card.paidAmount ?? 0);
  if (bill <= 0) return { bill: outstanding, paid: 0, left: outstanding };
  if (outstanding < bill) {
    // The outstanding is what is really left; the gap is the real payment.
    return { bill, paid: bill - outstanding, left: outstanding };
  }
  // Outstanding covers the whole bill (unbilled spends, fees…): the stored
  // paid amount is the only source for the statement view.
  const paid = Math.min(storedPaid, bill);
  return { bill, paid, left: bill - paid };
}

/**
 * Drop a receivable's pending alarms as soon as it is paid, edited or removed.
 * Lazy require: notificationService imports this store (circular otherwise).
 */
function cancelReceivableAlarms(id: string) {
  try {
    const svc = require('../../services/notificationService');
    svc.cancelReceivableReminders(id).catch((e: unknown) =>
      console.warn('[FinanceStore] notification cancel failed:', e)
    );
  } catch (e) { console.warn('[FinanceStore] notification cancel unavailable:', e); }
}

export interface Transaction {
  id: string;
  type: 'expense' | 'income' | 'credit_card_bill' | 'lent' | 'borrowed' | 'fixed_expense' | 'fuel_purchase' | 'vehicle_service' | 'portfolio_buy' | 'portfolio_sell';
  amount: number; // in paise
  currency: string;
  date: string; // ISO string
  category: string;
  notes?: string;
  source: 'manual' | 'kite_sync';
  paymentMode?: string; // 'upi' | 'card' | 'cash' | 'bank' | 'hp_pay'
  linkedCardId?: string;
  /** The vehicle a fuel/service transaction belongs to. */
  linkedVehicleId?: string;
  /** The fuel fill a fuel_purchase transaction belongs to (stable link). */
  linkedFuelFillId?: string;
}

/**
 * One EMI plan on a credit card. A card can carry several. Due charges are
 * auto-posted as ordinary transactions (category 'EMI', linked to the card)
 * on the card's billing day of each due period — see applyDueCardEmis.
 * Persisted inside the card row as emis_json (migration 0064).
 */
export interface CardEmi {
  id: string;
  label: string;
  amountPaise: number; // per charge, in paise
  /** Charge every N months (1 = monthly, 2 = bimonthly, 3 = quarterly…). */
  frequencyMonths: number;
  /** First charge period, 'YYYY-MM'. */
  startMonth: string;
  /** Day of the month the charge posts (1-31). Defaults to the card's billing day. */
  chargeDay?: number;
  /** Total charges before the EMI ends (0 = no end date). */
  installmentsTotal: number;
}

export interface CreditCard {
  id: string;
  name: string;
  network: 'VISA' | 'Mastercard' | 'RuPay' | 'Amex';
  endingWith: string;
  billingDay: number;
  balance: number; // in paise
  dueDate: string; // ISO date string
  bank?: string;
  cardLimit?: number; // in paise
  currentOutstanding?: number; // in paise
  billAmount?: number; // current bill statement amount (paise)
  paidAmount?: number; // amount paid toward this bill (paise)
  annualCharge?: number; // annual maintenance charge in paise (0 = free)
  annualChargeDate?: string; // next AMC due date (ISO date string)
  isLtf?: boolean; // lifetime free card
  /** Reward points collected on the card (see cardRewards.ts for the value) */
  points?: number;
  /** Active + finished EMI plans on this card (emis_json column). */
  emis?: CardEmi[];
}

export interface Receivable {
  id: string;
  personName: string;
  amount: number;   // in paise — the payable total (cashback NOT included)
  paidAmount: number; // in paise (0 = unpaid)
  /**
   * Cashback deducted from the original bill via a −% action, in paise.
   * Informational only: it is NOT part of `amount`, is never written to the
   * receive log, and never counts towards totals. It is shown on the entry
   * and in the share message next to the total ("not included in total").
   */
  cashback?: number;
  dueDate: string;  // ISO date string
  note?: string;
  type: 'lent' | 'borrowed';
  status?: 'pending' | 'partial' | 'paid';
}

/**
 * Advance-credit (negative balance) helpers for lent/borrowed.
 *
 * When more is received than is outstanding for a person, the excess is NOT
 * dropped: it stays on the books as a negative outstanding balance
 * (paidAmount > amount). A dedicated credit row has amount 0 and
 * paidAmount = the credit, so its outstanding is exactly -credit. Adding a
 * new lent/borrowed expense for the same person + type automatically
 * consumes the credit (planCreditConsumption) — the new entry starts
 * partially/fully paid and the credit shrinks by the same amount. Credits
 * never cross types: a lent credit only offsets future lent entries, a
 * borrowed credit only future borrowed entries.
 */
export function receivablePersonKey(personName: string): string {
  return (personName || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Signed outstanding (paise): positive = still owed, negative = advance credit. */
export function receivableOutstandingRaw(rec: Pick<Receivable, 'amount' | 'paidAmount'>): number {
  return (rec.amount || 0) - (rec.paidAmount || 0);
}

/** Advance credit carried by one row (paise received beyond its amount). */
export function receivableCreditPaise(rec: Pick<Receivable, 'amount' | 'paidAmount'>): number {
  return Math.max(0, -receivableOutstandingRaw(rec));
}

function samePersonType(
  rec: Receivable,
  personKey: string,
  type: Receivable['type'],
): boolean {
  return rec.type === type && receivablePersonKey(rec.personName) === personKey;
}

/** Total advance credit (paise) available for a person + type. */
export function personAdvanceCreditPaise(
  receivables: readonly Receivable[],
  personName: string,
  type: Receivable['type'],
): number {
  const key = receivablePersonKey(personName);
  return receivables
    .filter((r) => samePersonType(r, key, type))
    .reduce((sum, r) => sum + receivableCreditPaise(r), 0);
}

/** Net signed outstanding (paise) for a person + type; negative = credit held. */
export function personNetOutstandingPaise(
  receivables: readonly Receivable[],
  personName: string,
  type: Receivable['type'],
): number {
  const key = receivablePersonKey(personName);
  return receivables
    .filter((r) => samePersonType(r, key, type))
    .reduce((sum, r) => sum + receivableOutstandingRaw(r), 0);
}

export interface CreditConsumptionStep {
  id: string;
  /** paidAmount after consuming this row's share of credit. */
  newPaidAmount: number;
  /** A pure credit row (amount 0) fully consumed is removed, not left at ₹0. */
  deleteRow: boolean;
}

export interface CreditConsumptionPlan {
  /** Credit actually applied (≤ the wanted amount and ≤ available credit). */
  applied: number;
  /** Total credit that was available before consumption. */
  totalCredit: number;
  steps: CreditConsumptionStep[];
}

/**
 * Plan consuming advance credit against a new expense, oldest credit first.
 * Pure — the caller applies the steps to the store and enqueues sync ops.
 */
export function planCreditConsumption(
  receivables: readonly Receivable[],
  personName: string,
  type: Receivable['type'],
  wantedPaise: number,
): CreditConsumptionPlan {
  const key = receivablePersonKey(personName);
  const carriers = receivables
    .filter((r) => samePersonType(r, key, type) && receivableCreditPaise(r) > 0)
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const totalCredit = carriers.reduce((s, r) => s + receivableCreditPaise(r), 0);
  let remaining = Math.min(Math.max(0, Math.round(wantedPaise || 0)), totalCredit);
  const appliedTotal = remaining;
  const steps: CreditConsumptionStep[] = [];
  for (const row of carriers) {
    if (remaining <= 0) break;
    const take = Math.min(receivableCreditPaise(row), remaining);
    const newPaidAmount = (row.paidAmount || 0) - take;
    steps.push({
      id: row.id,
      newPaidAmount,
      deleteRow: (row.amount || 0) === 0 && newPaidAmount <= 0,
    });
    remaining -= take;
  }
  return { applied: appliedTotal, totalCredit, steps };
}

export interface GroupReceivePlan {
  applied: number;
  /** Leftover after every outstanding entry is covered — becomes advance credit. */
  creditPaise: number;
  updates: Array<{ id: string; paidAmount: number }>;
  deletes: string[];
  breakdown: ReceiveLogEntry['breakdown'];
}

/**
 * Plan applying a received amount oldest-first across a person's outstanding
 * entries. Fully covered entries are deleted; a partially covered entry is
 * reduced. Any pool left over is returned as creditPaise (never dropped) so
 * the caller can store it as a negative balance against future expenses.
 * Pure — the caller applies the plan to the store and enqueues sync ops.
 */
export function planGroupReceive(
  items: readonly Receivable[],
  amountPaise: number,
): GroupReceivePlan {
  let pool = Math.max(0, Math.round(amountPaise || 0));
  const total = pool;
  const outstanding = items
    .filter((r) => receivableOutstandingRaw(r) > 0)
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const updates: GroupReceivePlan['updates'] = [];
  const deletes: string[] = [];
  const breakdown: ReceiveLogEntry['breakdown'] = [];
  for (const item of outstanding) {
    if (pool <= 0) break;
    const remaining = receivableOutstandingRaw(item);
    const applied = Math.min(pool, remaining);
    breakdown.push({ label: item.note?.trim() || 'Entry', date: item.dueDate, applied });
    if (applied >= remaining) {
      deletes.push(item.id);
    } else {
      updates.push({ id: item.id, paidAmount: (item.paidAmount || 0) + applied });
    }
    pool -= applied;
  }
  return { applied: total - pool, creditPaise: pool, updates, deletes, breakdown };
}

/**
 * Cashback helpers for lent/borrowed percentage deductions.
 *
 * Tapping −5% (or a custom %) on an entry reduces the payable amount; the
 * deducted paise are recorded separately as `cashback` on that entry — NOT
 * included in the amount/total and never written to the receive log. The
 * share message surfaces it next to the total so the person sees both.
 */

/** Cashback carried by one row, in paise (0 when absent/invalid). */
export function receivableCashbackPaise(rec: Pick<Receivable, 'cashback'>): number {
  return Math.max(0, Math.round(rec.cashback || 0));
}

/** Total cashback across a person's entries, in paise. */
export function groupCashbackPaise(items: readonly Receivable[]): number {
  return items.reduce((sum, r) => sum + receivableCashbackPaise(r), 0);
}

/**
 * Deduct `pct`% from `basePaise`: returns the reduced amount and the exact
 * deducted paise (which becomes cashback). Pure; pct clamped to 0–100.
 */
export function applyPercentDiscountPaise(
  basePaise: number,
  pct: number,
): { amountPaise: number; deductedPaise: number } {
  const base = Math.max(0, Math.round(basePaise || 0));
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  const deductedPaise = Math.round((base * p) / 100);
  return { amountPaise: base - deductedPaise, deductedPaise };
}

/** Whole-rupee IN formatting used by the share message (matches legacy output). */
function shareRupees(paise: number): string {
  return Math.round(paise / 100).toLocaleString('en-IN');
}

/**
 * Build the per-person share text: one `NOTE -> amount DUE DATE` line per
 * entry (oldest first), then — only when cashback was deducted — a CASHBACK
 * line stating it is not included in the total, then TOTAL last. Pure.
 */
export function buildLentGroupShareMessage(items: readonly Receivable[]): string {
  const sorted = [...items].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
  );
  const lines = sorted.map((item) => {
    const d = new Date(item.dueDate);
    const month = d.toLocaleDateString('en-US', { month: 'long' }).toUpperCase();
    const day = d.getDate();
    const suffix =
      day % 10 === 1 && day !== 11
        ? 'ST'
        : day % 10 === 2 && day !== 12
          ? 'ND'
          : day % 10 === 3 && day !== 13
            ? 'RD'
            : 'TH';
    const outstanding = (item.amount || 0) - (item.paidAmount || 0);
    const amountLabel =
      outstanding < 0
        ? `ADVANCE CREDIT -${shareRupees(-outstanding)}`
        : shareRupees(outstanding);
    const noteLabel = item.note && item.note.trim() ? item.note.trim() : 'CARD';
    return `${noteLabel} -> ${amountLabel} ${month} ${day}${suffix}`;
  });
  const total = sorted.reduce(
    (sum, item) => sum + ((item.amount || 0) - (item.paidAmount || 0)),
    0,
  );
  let text = lines.join('\n');
  const cashback = groupCashbackPaise(sorted);
  if (cashback > 0) {
    text += `\n\nCASHBACK ${shareRupees(cashback)} (NOT INCLUDED IN TOTAL)`;
  }
  text += `\n\nTOTAL ${shareRupees(total)}`;
  return text;
}

export interface BankAccount {
  id: string;
  title: string;
  amount: number; // in paise
}

/** A wallet balance (Amazon Pay, PayPal, PhonePe, ...). */
export interface Wallet {
  id: string;
  name: string;
  amount: number; // in paise
}

/**
 * Wallet providers the app offers out of the box. The ids are stable so a
 * seeded row keeps its balance across devices.
 */
export const WALLET_PROVIDERS: { id: string; name: string }[] = [
  { id: 'amazon_pay', name: 'Amazon Pay' },
  { id: 'phonepe', name: 'PhonePe' },
  { id: 'zepto', name: 'Zepto' },
  { id: 'blinkit', name: 'Blinkit' },
  { id: 'bigbasket', name: 'BigBasket' },
  { id: 'hp_pay', name: 'HP Pay' },
];

/** Providers that were dropped from the catalog — their rows are pruned. */
const RETIRED_WALLET_IDS = ['paypal', 'airtel'];

export interface FixedExpense {
  id: string;
  name: string;
  amount: number; // in paise
  billingDay: number;
  category: string;
  lastPaidMonth: string; // e.g. "2026-06" or "2026-07"
  dueDate: string; // ISO date string
  /**
   * First due date (ISO) for expenses that start in the future (e.g. the
   * Edelweiss SIP from 2027-01-01). Before this date the expense is neither
   * paid nor due — cleaner than faking lastPaidMonth with a sentinel month,
   * which rendered as "paid this month" before the start date.
   */
  startsOn?: string;
}

export interface ExpectedIncome {
  id: string;
  name: string;
  amount: number; // in paise
  notes?: string;
  date: string; // ISO date string
}

export interface CategoryBudget {
  id: string;
  category: string;
  amountPaise: number; // monthly limit in paise
}

/**
 * Log of Receive actions on lent/borrowed receivables. Append-only audit
 * trail: entries are backed up to the cloud (`receive_logs` table, migration
 * 0065) through the central sync queue and restored on pull, so the log
 * survives reinstalls and is shared across devices. Entries are never
 * deleted — consuming advance credit later only adds new expenses, it does
 * not rewrite history.
 */
export interface ReceiveLogEntry {
  id: string;
  date: string; // ISO
  personName: string;
  type: 'lent' | 'borrowed';
  amount: number; // paise received
  /** Paise beyond the total outstanding — kept as advance credit (negative
   *  balance) for the person and auto-adjusted on their next expense. */
  unapplied: number;
  breakdown: Array<{ label: string; date: string; applied: number }>;
}

/** Parse a receive log's breakdown_json column defensively (string or array). */
export function parseReceiveLogBreakdown(raw: unknown): ReceiveLogEntry['breakdown'] {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const out: ReceiveLogEntry['breakdown'] = [];
  for (const r of arr) {
    if (!r || typeof r !== 'object') continue;
    const it = r as Record<string, unknown>;
    out.push({
      label: typeof it.label === 'string' ? it.label : '',
      date: typeof it.date === 'string' ? it.date : '',
      applied: Math.max(0, Math.round(Number(it.applied) || 0)),
    });
  }
  return out;
}

/** A receive log entry as a `receive_logs` row (snake_case, full row). */
export function receiveLogToRow(entry: ReceiveLogEntry, userId?: string): Record<string, unknown> {
  return {
    id: entry.id,
    user_id: userId || null,
    person_name: entry.personName,
    type: entry.type,
    amount: entry.amount,
    unapplied: entry.unapplied,
    breakdown_json: JSON.stringify(entry.breakdown ?? []),
    date: entry.date,
  };
}

/** A `receive_logs` cloud row mapped back to a local ReceiveLogEntry. */
export function receiveLogFromRow(r: Record<string, unknown>): ReceiveLogEntry {
  return {
    id: r.id as string,
    date: typeof r.date === 'string' ? r.date : '',
    personName: (r.person_name as string) ?? '',
    type: ((r.type as string) === 'borrowed' ? 'borrowed' : 'lent') as ReceiveLogEntry['type'],
    amount: Math.round(Number(r.amount) || 0),
    unapplied: Math.round(Number(r.unapplied) || 0),
    breakdown: parseReceiveLogBreakdown(r.breakdown_json ?? r.breakdown),
  };
}

/**
 * Union-merge for the append-only receive log (unlike the cloud-wins
 * reconcileById used for editable finance rows): cloud entries restore the
 * log on a fresh device, local-only entries (offline, not yet flushed — or
 * the pre-cloud log being backed up for the first time) are KEPT, and
 * nothing is ever dropped. Matching ids take the cloud row unless the local
 * row has a pending sync op. Result is newest-first; returns the local
 * array itself when nothing changed so pulls never repaint. Pure — the
 * pendingIds set is the caller's snapshot, unioned here with the live
 * synchronous registry at merge time.
 */
export function mergeReceiveLogEntries(
  local: readonly ReceiveLogEntry[],
  cloud: readonly ReceiveLogEntry[],
  pendingIds: Set<string> = new Set(),
): ReceiveLogEntry[] {
  const pending = new Set(pendingIds);
  try {
    // Lazy require: pendingRegistry is tiny, but keep this store free of a
    // static services import cycle (syncQueue lazy-requires stores too).
    const { peekPending } = require('../../services/pendingRegistry');
    for (const k of peekPending() as string[]) {
      if (k.startsWith('receive_logs|')) pending.add(k);
    }
  } catch (e) { console.warn('[FinanceStore] pending registry unavailable:', e); }

  const byId = new Map<string, ReceiveLogEntry>();
  for (const c of cloud) {
    if (c?.id) byId.set(c.id, c);
  }
  for (const l of local) {
    if (!l?.id) continue;
    if (!byId.has(l.id) || pending.has(`receive_logs|${l.id}`)) byId.set(l.id, l);
  }
  const merged = [...byId.values()].sort((a, b) => {
    const da = new Date(a.date).getTime() || 0;
    const db = new Date(b.date).getTime() || 0;
    if (db !== da) return db - da;
    return b.id.localeCompare(a.id);
  });
  return listsEqual(merged, local) ? (local as ReceiveLogEntry[]) : merged;
}

// ── SMS auto-capture ─────────────────────────────────────────────────────

/** The card fields the SMS pipeline may touch, snapshotted for exact undo. */
export interface SmsAppliedCardState {
  balance: number;
  currentOutstanding?: number;
  billAmount?: number;
  paidAmount?: number;
  dueDate: string;
}

/** One captured message, parsed and waiting for (or done with) review. */
export interface SmsInboxEntry {
  id: string;
  fingerprint: string;
  parsed: ParsedCardSms;
  status: 'pending' | 'applied' | 'ignored' | 'needs_review';
  createdAt: string;
  /** Ids of copies merged into this row (a notification may carry one). */
  mergedIds?: string[];
  applied?: {
    cardId?: string;
    /** Bank account the message updated (balance alerts). */
    accountId?: string;
    transactionId?: string;
    previousCard?: SmsAppliedCardState;
    /** The account balance before the update, for exact undo. */
    previousAccountAmount?: number;
    /** The lent entry settled by a received payment. */
    receivableId?: string;
    previousReceivablePaidAmount?: number;
    previousReceivableStatus?: Receivable['status'];
    /** Wallet the milk subscription was taken from (exact undo). */
    walletId?: string;
    previousWalletAmount?: number;
    /** Fuel fill logged from this message (HP Pay review). */
    fuelFillId?: string;
    /** Lent entry created by a "for someone else" split (deleted on undo). */
    createdReceivableId?: string;
    /** Every lent entry a multi-person split created (deleted on undo). */
    createdReceivableIds?: string[];
    /** Existing entries a split added to, with their state before it. */
    previousReceivables?: Array<{ id: string; amount: number; cashback?: number; paidAmount: number }>;
  };
  note?: string;
}

/** The user's corrections in the review sheet. */
export interface SmsEntryPatch {
  cardId?: string;
  /** Bank account target for balance alerts. */
  accountId?: string;
  amountPaise?: number;
  merchant?: string | null;
  /** The category the user confirmed (or corrected) for the new transaction. */
  category?: string;
  kind?: 'spend' | 'payment' | 'balance';
  eventDate?: string;
  /** Settle this lent entry with the received amount (money coming back). */
  receivableId?: string;
  /**
   * Settle a whole person (oldest due first) instead of one entry: the same
   * maths as Receive on the Lent / Borrowed screen.
   */
  settlePerson?: string;
  /** Bank account a card payment left (its balance is reduced too). */
  payFromAccountId?: string;
  /** A credit that isn't from a person: add it to this account instead. */
  creditAccountId?: string;
  /** Wallet target for a balance alert (HP Pay, phone wallets). */
  walletId?: string;
  /**
   * Only move the card (balance / outstanding), do not create an expense
   * transaction: some alerts are just card information.
   */
  skipExpense?: boolean;
}

/** What applying one message would do to a card. */
export interface SmsApplicationPlan {
  card: CreditCard;
  next: Partial<CreditCard>;
  kind: 'spend' | 'payment' | 'statement' | 'balance';
  amountPaise: number;
  transaction?: Omit<Transaction, 'id' | 'date'> & { date?: string };
}

/** What applying one balance alert would do to a bank account. */
export interface SmsAccountApplicationPlan {
  account: BankAccount;
  /** The absolute balance the message reports. */
  balancePaise: number;
}

const SMS_DEDUPE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/** What applying one inbox entry actually did (the sheet stays open on !ok). */
export interface SmsApplyResult {
  ok: boolean;
  /** Why nothing was applied, in words the sheet can show. */
  reason?: string;
  /** A short confirmation when something was recorded without a visible change. */
  note?: string;
}

/** One person's part of a shared spend. */
export interface SmsSplitShare {
  person: string;
  /** What they owe me for this spend, in paise. */
  amountPaise: number;
  /** Add to this existing entry instead of creating a new one. */
  receivableId?: string;
  /** The exact discount recorded on the entry (a −5% style adjustment). */
  cashbackPaise?: number;
  /** They owe me (lent, default) or I owe them (borrowed). */
  type?: 'lent' | 'borrowed';
}

/** The person / share decisions of a "for someone else" save. */
export interface SmsSplitOptions {
  /** The transaction name shown on my expense and on each lent entry. */
  title: string;
  /** The full amount charged / debited once. */
  amountPaise: number;
  /** The parts other people owe; whatever is left is mine. */
  shares: SmsSplitShare[];
  category?: string;
  cardId?: string;
  /** The bank account the money left from, when it was not a card. */
  accountId?: string;
  /** The wallet the money left from, when it was not a card. */
  walletId?: string;
}

/**
 * The spend this message repeats: same card, same amount, inside three days.
 * One helper for the plan and for the apply path, so a duplicate can never
 * be silently dropped by one and applied by the other.
 */
export function duplicateSmsSpend(
  parsed: ParsedCardSms,
  card: CreditCard,
  transactions: Transaction[],
): Transaction | undefined {
  if (parsed.kind !== 'spend' || parsed.amountPaise == null) return undefined;
  return transactions.find(
    (t) =>
      t.linkedCardId === card.id &&
      t.type === 'expense' &&
      t.amount === parsed.amountPaise &&
      Math.abs(new Date(t.date).getTime() - parsed.receivedAt) < SMS_DEDUPE_WINDOW_MS,
  );
}

/** The card a message belongs to: last four first, then the only bank match. */
export function findCardForSms(cards: CreditCard[], parsed: ParsedCardSms): CreditCard | null {
  // "A/c XX0955" alone is a bank account, never a credit card. A message that
  // names BOTH (the merged platform + bank + card copies) is still a card
  // message: the card number decides.
  if (parsed.accountLast4 && !parsed.cardLast4) return null;
  const last4 = (parsed.cardLast4 ?? '').replace(/\D/g, '').slice(-4);
  if (last4) {
    const byLast4 = cards.filter((c) => (c.endingWith ?? '').replace(/\D/g, '').slice(-4) === last4);
    if (byLast4.length === 1) return byLast4[0];
    if (byLast4.length > 1) {
      // Several cards share the last four: the bank in the message decides.
      const bank = (parsed.bankKey ?? '').split('_')[0];
      const withBank = byLast4.find((c) => `${c.bank ?? ''} ${c.name}`.toLowerCase().includes(bank));
      return withBank ?? byLast4[0];
    }
  }
  // Some senders write the number without a prefix the extractor knows
  // ("...card 7309" / "•••• 7309"): match a card's own last four in the
  // scrubbed body before giving up.
  for (const c of cards) {
    if (!c.endingWith) continue;
    const own = c.endingWith.replace(/\D/g, '').slice(-4);
    if (!own) continue;
    const re = new RegExp(`(?:^|\\D)${own}(?:\\D|$)`);
    if (re.test(parsed.redactedBody)) return c;
  }
  // Bank fallback: the message may name the bank in a different form than the
  // stored card ("HDFC Bank" vs a card titled "Millennia"). Only an
  // unambiguous match is used.
  const generic = new Set(['bank', 'card', 'credit', 'debit', 'limited', 'ltd', 'india', 'the']);
  const words = new Set<string>();
  if (parsed.bankKey) words.add(parsed.bankKey.split('_')[0]);
  for (const w of (parsed.issuer ?? '').toLowerCase().split(/\s+/)) {
    if (w.length >= 3 && !generic.has(w)) words.add(w);
  }
  for (const word of words) {
    const sameBank = cards.filter((c) =>
      `${c.bank ?? ''} ${c.name}`.toLowerCase().includes(word),
    );
    if (sameBank.length === 1) return sameBank[0];
  }
  return null;
}

/**
 * The bank account a balance alert belongs to. Accounts store only a title
 * (no number), so the bank name in the title is the match.
 */
export function findAccountForSms(accounts: BankAccount[], parsed: ParsedCardSms): BankAccount | null {
  // A title that carries the account's own last four is the exact match.
  const last4 = (parsed.accountLast4 ?? '').replace(/\D/g, '').slice(-4);
  if (last4.length === 4) {
    const byNumber = accounts.filter((a) => a.title.includes(last4));
    if (byNumber.length === 1) return byNumber[0];
  }
  if (!parsed.bankKey) return null;
  const word = parsed.bankKey.split('_')[0];
  const sameBank = accounts.filter((a) => a.title.toLowerCase().includes(word));
  return sameBank.length === 1 ? sameBank[0] : null;
}

/**
 * Turn a balance alert into an absolute bank-account correction.
 * Returns null when the message carries no readable balance or no account.
 */
export function planAccountSmsApplication(
  parsed: ParsedCardSms,
  accounts: BankAccount[],
  overrideAccountId?: string,
  overrideBalancePaise?: number,
): SmsAccountApplicationPlan | null {
  if (parsed.kind !== 'balance') return null;
  const balance = overrideBalancePaise ?? parsed.availableBalancePaise;
  if (balance == null || balance < 0) return null;
  const account = overrideAccountId
    ? accounts.find((a) => a.id === overrideAccountId)
    : findAccountForSms(accounts, parsed);
  if (!account) return null;
  return { account, balancePaise: balance };
}

/** An OTP follow-up draft is named `otp_<question id>`; finishing it closes the question. */
function resolveOtpDraft(questions: OtpQuestion[], entryId: string): OtpQuestion[] {
  if (!entryId.startsWith('otp_')) return questions;
  const questionId = entryId.slice(4);
  return questions.map((q) =>
    q.id === questionId && q.status === 'answered' ? { ...q, status: 'resolved' } : q,
  );
}

function cardSnapshot(card: CreditCard): SmsAppliedCardState {
  return {
    balance: card.balance,
    currentOutstanding: card.currentOutstanding,
    billAmount: card.billAmount,
    paidAmount: card.paidAmount,
    dueDate: card.dueDate,
  };
}

/**
 * Turn a parsed message into the card change it implies.
 * Returns null when nothing safe can be applied (no card, no amount, or the
 * spend is already tracked as a transaction).
 */
export function planSmsApplication(
  parsed: ParsedCardSms,
  cards: CreditCard[],
  transactions: Transaction[],
  overrideCardId?: string,
): SmsApplicationPlan | null {
  const card = overrideCardId
    ? cards.find((c) => c.id === overrideCardId)
    : findCardForSms(cards, parsed);
  if (!card) return null;

  if (parsed.kind === 'statement' && parsed.billAmountPaise != null) {
    return {
      card,
      kind: 'statement',
      amountPaise: parsed.billAmountPaise,
      next: {
        billAmount: parsed.billAmountPaise,
        dueDate: parsed.dueDate ?? card.dueDate,
        // A statement starts a new bill: last cycle's payments no longer
        // count against it.
        paidAmount: 0,
      },
    };
  }

  const amount = parsed.amountPaise;
  if (
    amount != null &&
    (parsed.kind === 'spend' || parsed.kind === 'payment' ||
      parsed.kind === 'refund' || parsed.kind === 'credit')
  ) {
    if (parsed.kind === 'spend') {
      if (duplicateSmsSpend(parsed, card, transactions)) return null;
      const merchantName = parsed.merchant ?? parsed.redactedBody;
      // The user's own earlier categorisation wins over the generic detector;
      // a UPI id seen in past notes counts as the same payee.
      const vpa = extractVpa(parsed.redactedBody);
      const learned = learnedCategoryFor(parsed.merchant, vpa, transactions);
      return {
        card,
        kind: 'spend',
        amountPaise: amount,
        next: {
          balance: card.balance + amount,
          currentOutstanding: (card.currentOutstanding ?? card.balance) + amount,
        },
        transaction: {
          type: 'expense',
          amount,
          currency: 'INR',
          date: new Date(parsed.receivedAt).toISOString(),
          category: learned ?? autoDetectCategory(merchantName, 'expense'),
          // The merchant stays the name; the SMS origin is a note, not a tag
          // glued to the payee.
          notes: `${parsed.merchant ?? 'Card spend'}${parsed.refId ? ` — Ref ${parsed.refId}` : ' — SMS'}`,
          source: 'manual',
          paymentMode: 'card',
          linkedCardId: card.id,
        },
      };
    }
    if (parsed.kind === 'payment') {
      return {
        card,
        kind: 'payment',
        amountPaise: amount,
        next: {
          balance: Math.max(0, card.balance - amount),
          currentOutstanding: Math.max(0, (card.currentOutstanding ?? card.balance) - amount),
          paidAmount: (card.paidAmount ?? 0) + amount,
        },
      };
    }
    // A refund / credit reduces what is owed but is not a bill payment.
    return {
      card,
      kind: 'payment',
      amountPaise: amount,
      next: {
        balance: Math.max(0, card.balance - amount),
        currentOutstanding: Math.max(0, (card.currentOutstanding ?? card.balance) - amount),
      },
    };
  }

  // An "available limit" alert directly corrects the outstanding.
  if (parsed.availableLimitPaise != null && (card.cardLimit ?? 0) > 0) {
    const outstanding = Math.max(0, (card.cardLimit as number) - parsed.availableLimitPaise);
    if (outstanding !== card.balance) {
      return {
        card,
        kind: 'balance',
        amountPaise: outstanding,
        next: { balance: outstanding, currentOutstanding: outstanding },
      };
    }
  }
  return null;
}

interface FinanceState {
  transactions: Transaction[];
  cards: CreditCard[];
  receivables: Receivable[];
  accounts: BankAccount[];
  wallets: Wallet[];
  /** Captured bank/card SMS, already parsed and privacy-scrubbed. */
  smsInbox: SmsInboxEntry[];
  /**
   * Identities (see smsIdentity) of messages already applied or ignored.
   * Persisted and mirrored to the cloud, so a message recovered after an
   * update/reinstall can never be deducted a second time.
   */
  smsAppliedLedger: string[];
  /** Record one identity in the ledger (idempotent, capped). */
  rememberSmsIdentity: (parsed: ParsedCardSms) => void;
  /** Union identities pulled from the cloud into the ledger. */
  mergeSmsLedger: (identities: string[]) => void;
  /** OTPs that may need a "did the payment go through?" answer. */
  otpQuestions: OtpQuestion[];
  /** The user's corrections, keyed by the message's number-free template. */
  smsKindHints: Record<string, SheetKind>;
  /** Remember the type the user chose for one message template. */
  learnSmsKind: (templateKey: string, kind: SheetKind) => void;
  /** The card last chosen for a bank/sender, for alerts with no card digits. */
  smsCardHints: Record<string, string>;
  /** Remember the card chosen for one bank/sender. */
  rememberSmsCard: (hintKey: string, cardId: string) => void;
  /** The user's renames for a UPI id / merchant, keyed by smsMerchantKey. */
  smsMerchantHints: Record<string, string>;
  /** Remember a friendlier name for one payee. */
  learnSmsMerchant: (hintKey: string, name: string) => void;
  /** Create any missing standard wallet rows (idempotent). */
  seedWallets: (userId?: string) => void;
  /** Add a custom wallet (id derived from its name). */
  addWallet: (name: string, userId?: string) => void;
  setWalletAmount: (id: string, amount: number, userId?: string) => void;
  deleteWallet: (id: string, userId?: string) => void;
  fixedExpenses: FixedExpense[];
  categoryBudgets: CategoryBudget[];
  lastSyncedAt: string | null;
  notifications: Array<{ id: string; title: string; body: string; date: string; read: boolean }>;
  addNotification: (title: string, body: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  payzappLoads: Array<{ id: string; amount: number; date: string }>;
  addPayzappLoad: (amount: number) => void;
  editPayzappLoad: (id: string, amount: number) => void;
  resetPayzappLoadsIfNewMonth: () => void;
  expectedIncomes: ExpectedIncome[];
  addExpectedIncome: (item: Omit<ExpectedIncome, 'id'>, userId?: string) => void;
  editExpectedIncome: (id: string, updated: Partial<ExpectedIncome>, userId?: string) => void;
  deleteExpectedIncome: (id: string, userId?: string) => void;
  monthlyBudget: number; // in rupees (not paise)
  setMonthlyBudget: (amount: number, userId?: string) => void;
  setCategoryBudget: (category: string, amountPaise: number, userId?: string) => void;
  deleteCategoryBudget: (category: string, userId?: string) => void;
  getCategoryBudgetFor: (category: string) => CategoryBudget | undefined;
  addTransaction: (transaction: Omit<Transaction, 'id' | 'date'> & { date?: string }, userId?: string) => string;
  editTransaction: (id: string, updated: Partial<Transaction>, userId?: string) => void;
  deleteTransaction: (id: string, userId?: string) => void;
  editAccountBalance: (id: string, amount: number, userId?: string) => void;
  addReceivable: (
    item: Omit<Receivable, 'id'>,
    userId?: string,
  ) => { id: string; appliedCredit: number; remainingCredit: number };
  editReceivable: (id: string, updated: Partial<Receivable>, userId?: string) => void;
  markReceivablePayment: (id: string, paymentAmount: number, userId?: string) => void;
  /**
   * Apply a received amount across ALL of a person's outstanding entries
   * (oldest first). Excess beyond the total outstanding is stored as advance
   * credit (a negative balance row) and auto-adjusted on the next expense
   * added for the same person + type — see planGroupReceive.
   */
  receiveForPerson: (
    personName: string,
    type: Receivable['type'],
    amountPaise: number,
    userId?: string,
  ) => { applied: number; creditPaise: number; remainingCredit: number; breakdown: ReceiveLogEntry['breakdown'] };
  deleteReceivable: (id: string, userId?: string) => void;
  receiveLog: ReceiveLogEntry[];
  addReceiveLog: (entry: Omit<ReceiveLogEntry, 'id' | 'date'>, userId?: string) => void;
  clearReceiveLog: () => void;
  editCard: (id: string, updated: Partial<CreditCard>, userId?: string) => void;
  addCard: (card: Omit<CreditCard, 'id'>, userId?: string) => void;
  deleteCard: (id: string, userId?: string) => void;
  markCardBillPaid: (id: string, paymentAmount: number, userId?: string) => void;
  /** Roll a settled card's past due date to the next billing cycle. */
  rollCardDueDates: (userId?: string) => void;
  markFixedExpensePaid: (id: string, userId?: string) => void;
  payFixedExpenseWithAmount: (id: string, amountPaise: number, userId?: string) => void;
  unmarkFixedExpensePaid: (id: string, userId?: string) => void;
  getTotalBalance: () => number;
  /** Sum of the wallet balances (they are cash and count towards the balance). */
  getWalletTotal: () => number;
  getMonthlyExpenses: () => number;
  getMonthlyIncome: () => number;
  setLastSyncedAt: (ts: string) => void;
  /** Parse a drained native capture batch into the inbox (returns new count). */
  ingestCapturedSms: (
    messages: RawCardSms[],
    otpAnswers?: Array<{ id: string; answer: OtpAnswer }>,
    userId?: string,
  ) => number;
  /** Apply one inbox entry to its card (with optional user corrections). */
  applySmsEntry: (id: string, patch?: SmsEntryPatch, userId?: string) => SmsApplyResult;
  /**
   * Tag a card spend to a person: the card is charged the full amount, only
   * `mySharePaise` becomes an expense, and the rest becomes a lent entry.
   */
  applySmsSplit: (id: string, opts: SmsSplitOptions, userId?: string) => SmsApplyResult;
  /**
   * Sid's Farm delivery: log the milk expense (₹66, PhonePe by default) or
   * link the real payment alert when one arrived around the same time.
   */
  applyMilkDelivery: (id: string, userId?: string) => void;
  /** The HP Pay fuel fill was saved: close its review entry. */
  markFuelSmsLogged: (id: string, fuelFillId: string) => void;
  ignoreSmsEntry: (id: string) => void;
  /** Put an ignored entry back into review (a decision can be reconsidered). */
  reopenSmsEntry: (id: string, userId?: string) => void;
  undoSmsEntry: (id: string, userId?: string) => void;
  answerOtpQuestion: (id: string, answer: OtpAnswer) => void;
}

/** Full snake_case receivables row for create/update sync ops (self-healing). */
function enqueueReceivableRow(action: 'create' | 'update', rec: Receivable, userId?: string) {
  try {
    enqFlush('receivables', action, {
      id: rec.id, user_id: userId || null,
      person_name: rec.personName, amount: rec.amount,
      paid_amount: rec.paidAmount, due_date: rec.dueDate,
      note: rec.note ?? null, type: rec.type,
      status: rec.status ?? 'pending',
      cashback: receivableCashbackPaise(rec),
    });
  } catch (e) { console.warn('[FinanceStore] receivable sync failed:', e); }
}

function enqFlush(entity: string, action: string, data: Record<string, unknown>) {
  try {
    const { enqueue, processSyncQueue } = require('../../services/syncQueue');
    enqueue(entity, action, data).finally(() => {
      processSyncQueue().catch((e: Error) => console.warn('[FinanceStore] flush failed:', e));
    }).catch((e: Error) => console.warn('[FinanceStore] enqueue failed:', e));
  } catch (e) { console.warn('[FinanceStore] enqFlush failed:', e); }
}

/**
 * Full snake_case fixed_expenses row for upserts.
 *
 * A partial `update` can wedge the sync queue forever: when the row is not in
 * the cloud, the queue falls back to an upsert, which fails on the NOT NULL
 * columns the partial payload omits (name, billing_day, category). Always
 * sending the complete row makes the write self-healing (update or insert).
 */
function fixedExpenseRow(f: FixedExpense, userId?: string | null): Record<string, unknown> {
  return {
    id: f.id,
    user_id: userId || null,
    name: f.name,
    amount: f.amount,
    billing_day: f.billingDay,
    category: f.category,
    last_paid_month: f.lastPaidMonth,
    due_date: f.dueDate,
    starts_on: f.startsOn ?? null,
  };
}

/**
 * The reverse of the garage sync: a fuel_purchase transaction and its fuel
 * fill are two views of the same purchase. Editing the transaction (amount,
 * date) moves the fill — and the price per liter is recomputed from the
 * liters, so the fill never disagrees with itself.
 *
 * `next` = null means the transaction was deleted.
 */
function syncFuelFillFromTransaction(
  prev: Transaction,
  next: Partial<Transaction> | null,
  userId?: string
) {
  if (prev.type !== 'fuel_purchase') return;
  const fillId = prev.linkedFuelFillId;
  if (!fillId) return;
  try {
    // Lazy require: the garage store imports the finance store, so a static
    // import here would be circular.
    const { useGarageStore } = require('../garage/store');
    const garage = useGarageStore.getState();
    const fill = garage.fills.find((f: any) => f.id === fillId);
    if (!fill) return;
    if (!next) {
      garage.deleteFuelFill(fillId, userId);
      return;
    }
    const amount = next.amount ?? fill.amount;
    const date = next.date ?? fill.date;
    // Keep the fill internally consistent: the price follows the amount.
    const liters = Number(fill.liters) || 0;
    const pricePerLiter =
      liters > 0 ? Math.round(amount / liters) : Number(fill.pricePerLiter) || 0;
    if (amount === fill.amount && date === fill.date) return;
    garage.editFuelFill(fillId, { amount, date, pricePerLiter }, userId);
  } catch (e) {
    console.warn('[FinanceStore] fuel fill reverse sync failed:', e);
  }
}

/**
 * The next due date of a card: the next occurrence of the billing day that is
 * strictly after today. A billing day of 31 is clamped to the last day of a
 * short month (31 Jan → 28 Feb, never 3 March).
 */
export function nextCardDueDate(billingDay: number, now: Date = new Date()): Date {
  const day = Math.min(Math.max(Math.round(billingDay) || 1, 1), 31);
  const candidate = (year: number, month: number): Date => {
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    const due = new Date(year, month, Math.min(day, lastDayOfMonth));
    due.setHours(0, 0, 0, 0);
    return due;
  };
  let year = now.getFullYear();
  let month = now.getMonth();
  let due = candidate(year, month);
  if (due.getTime() <= now.getTime()) {
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
    due = candidate(year, month);
  }
  return due;
}

/**
 * A card whose statement is settled (nothing left to pay) must not keep a due
 * date in the past: it rolls to the next occurrence of the billing day. Returns
 * the new ISO date, or null when the card is not past due or still owes money.
 */
export function rolledCardDueDate(
  card: Pick<CreditCard, 'dueDate' | 'billingDay' | 'billAmount' | 'balance' | 'currentOutstanding' | 'paidAmount'>,
  now: Date = new Date(),
): string | null {
  const due = new Date(card.dueDate);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  if (dueDay >= today) return null;
  const billLeft = cardBillNumbers(card).left;
  if (billLeft > 0) return null;
  return nextCardDueDate(card.billingDay, now).toISOString();
}

/**
 * A card as a database row. The FULL row is always queued (not just the
 * changed fields) so the sync queue can fall back to an upsert when the cloud
 * has no such row yet — an upsert needs every NOT NULL column.
 */
function cardToRow(card: CreditCard, userId?: string): Record<string, unknown> {
  return {
    id: card.id,
    user_id: userId || null,
    name: card.name,
    network: card.network,
    ending_with: card.endingWith,
    billing_day: card.billingDay,
    balance: card.balance,
    due_date: card.dueDate,
    bank: card.bank ?? null,
    card_limit: card.cardLimit ?? null,
    current_outstanding: card.currentOutstanding ?? null,
    bill_amount: card.billAmount ?? 0,
    paid_amount: card.paidAmount ?? 0,
    annual_charge: card.annualCharge ?? 0,
    annual_charge_date: card.annualChargeDate ?? null,
    is_ltf: card.isLtf ?? false,
    points: card.points ?? 0,
    emis_json: JSON.stringify(card.emis ?? []),
  };
}

/** Parse a card's emis_json column defensively (old rows / web writes). */
export function parseCardEmis(raw: unknown): CardEmi[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const out: CardEmi[] = [];
  for (const r of arr) {
    if (!r || typeof r !== 'object') continue;
    const it = r as Record<string, unknown>;
    const amountPaise = Number(it.amountPaise ?? it.amount_paise ?? 0);
    const label = typeof it.label === 'string' ? it.label : '';
    const startMonth = typeof it.startMonth === 'string' && /^\d{4}-\d{2}$/.test(it.startMonth) ? it.startMonth : '';
    if (!label || !startMonth || !(amountPaise > 0)) continue;
    const frequencyMonths = Math.max(1, Math.min(24, Math.round(Number(it.frequencyMonths ?? 1)) || 1));
    const installmentsTotal = Math.max(0, Math.round(Number(it.installmentsTotal ?? 0)) || 0);
    const rawDay = Math.round(Number(it.chargeDay ?? it.charge_day ?? 0)) || 0;
    const chargeDay = rawDay >= 1 && rawDay <= 31 ? rawDay : undefined;
    out.push({
      id: typeof it.id === 'string' && it.id ? it.id : `emi_${Math.random().toString(36).substring(2, 9)}`,
      label,
      amountPaise: Math.round(amountPaise),
      frequencyMonths,
      startMonth,
      chargeDay,
      installmentsTotal,
    });
  }
  return out;
}

function emiMonthIndex(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return y * 12 + (m - 1);
}

function emiMonthKey(index: number): string {
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Period months ('YYYY-MM') an EMI falls due on or before `throughMonth`:
 * startMonth, then every frequencyMonths, capped at installmentsTotal
 * charges (0 = unbounded).
 */
export function emiDuePeriods(emi: CardEmi, throughMonth: string): string[] {
  const freq = Math.max(1, Math.round(emi.frequencyMonths) || 1);
  const start = emiMonthIndex(emi.startMonth);
  const end = emiMonthIndex(throughMonth);
  const cap = emi.installmentsTotal > 0 ? emi.installmentsTotal : Infinity;
  const periods: string[] = [];
  for (let idx = start; idx <= end && periods.length < cap; idx += freq) {
    periods.push(emiMonthKey(idx));
  }
  return periods;
}

/** Deterministic transaction id for one EMI charge — replay-safe. */
export function emiChargeId(emiId: string, periodMonth: string): string {
  return `emi_${emiId}_${periodMonth}`;
}

/** The next period an EMI charges in, strictly after `afterMonth`. */
export function nextEmiPeriod(emi: CardEmi, afterMonth: string): string | null {
  const freq = Math.max(1, Math.round(emi.frequencyMonths) || 1);
  const start = emiMonthIndex(emi.startMonth);
  const after = emiMonthIndex(afterMonth);
  const cap = emi.installmentsTotal > 0 ? emi.installmentsTotal : Infinity;
  let count = 0;
  for (let idx = start; ; idx += freq) {
    count += 1;
    if (count > cap) return null;
    if (idx > after) return emiMonthKey(idx);
  }
}

/** The day of the month an EMI posts on (its own day, else the card's billing day). */
export function emiChargeDay(emi: CardEmi, billingDay: number): number {
  const day = Math.round(emi.chargeDay ?? billingDay ?? 1);
  return Math.min(31, Math.max(1, day));
}

/** Exact charge date of one EMI period (clamped to the month's length). */
export function emiChargeDate(
  emi: CardEmi,
  periodMonth: string,
  billingDay: number,
): Date {
  const [y, m] = periodMonth.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const day = Math.min(emiChargeDay(emi, billingDay), lastDay);
  return new Date(y, m - 1, day, 12, 0, 0);
}

/**
 * Installments already charged: periods whose exact charge date has passed.
 * Counting whole months made the last charge look paid before its day
 * arrived (an EMI starting last month showed "2/2 paid · Finished").
 */
export function emiPaidCount(emi: CardEmi, billingDay: number, now: Date = new Date()): number {
  const nowMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let paid = 0;
  for (const period of emiDuePeriods(emi, nowMonth)) {
    if (emiChargeDate(emi, period, billingDay).getTime() <= now.getTime()) paid += 1;
  }
  return paid;
}

/** True only when every installment has actually been charged. */
export function emiIsFinished(emi: CardEmi, billingDay: number, now: Date = new Date()): boolean {
  return emi.installmentsTotal > 0 && emiPaidCount(emi, billingDay, now) >= emi.installmentsTotal;
}

/** The next installment to charge: its period and exact date. */
export function nextEmiCharge(
  emi: CardEmi,
  billingDay: number,
  now: Date = new Date(),
): { period: string; date: Date } | null {
  const paid = emiPaidCount(emi, billingDay, now);
  if (emi.installmentsTotal > 0 && paid >= emi.installmentsTotal) return null;
  const freq = Math.max(1, Math.round(emi.frequencyMonths) || 1);
  const period = emiMonthKey(emiMonthIndex(emi.startMonth) + paid * freq);
  return { period, date: emiChargeDate(emi, period, billingDay) };
}

/**
 * This statement's EMI charge, if it has not posted yet: charges dated on or
 * before the billing day belong to the current statement; a charge after the
 * billing day rolls into the coming one and is not counted here.
 */
export function cardEmiCurrentStatement(
  card: Pick<CreditCard, 'emis' | 'billingDay'>,
  now: Date = new Date(),
): number {
  const billingDay = card.billingDay || 1;
  let total = 0;
  for (const emi of card.emis ?? []) {
    const next = nextEmiCharge(emi, billingDay, now);
    if (!next) continue; // finished
    if (emiChargeDay(emi, billingDay) > billingDay) continue; // coming statement
    if (next.date.getTime() > now.getTime()) total += emi.amountPaise;
  }
  return total;
}

/** Monthly commitment of a card's unfinished EMIs (paise per charge). */
export function cardEmiMonthlyTotal(
  card: Pick<CreditCard, 'emis' | 'billingDay'>,
  now: Date = new Date(),
): number {
  let total = 0;
  for (const emi of card.emis ?? []) {
    if (emiIsFinished(emi, card.billingDay || 1, now)) continue;
    total += emi.amountPaise;
  }
  return total;
}

export const getMinBalanceForAccount = (title: string): number => {
  const norm = title.toLowerCase();
  if (norm.includes('hdfc')) return 260000; // ₹2,600
  if (norm.includes('axis')) return 1010000; // ₹10,100
  if (norm.includes('sbi')) return 210000; // ₹2,100
  if (norm.includes('hsbc')) return 0;
  if (norm.includes('slice')) return 0;
  if (norm.includes('bob')) return 250000; // ₹2,500
  return 0;
};

/**
 * The persist storage of the finance store.
 *
 * The persist key is bumped with every schema change (see the repo rules), but
 * a bump must never throw away local data: when the new key is empty the
 * previous one is read and the migration carries it forward. Without this a
 * fresh install after an app update would lose every local edit that had not
 * been pushed to the cloud yet.
 */
const jsonStorage = createJSONStorage(() => AsyncStorage);
if (!jsonStorage) throw new Error('[FinanceStore] AsyncStorage is unavailable');
const PREVIOUS_STORAGE_KEYS = [
  'meridian-finance-storage-v16',
  'meridian-finance-storage-v15',
  'meridian-finance-storage-v14',
];
const financeStorage: PersistStorage<any> = {
  getItem: async (name: string) => {
    const current = await jsonStorage.getItem(name);
    if (current) return current;
    for (const key of PREVIOUS_STORAGE_KEYS) {
      try {
        const previous = await jsonStorage.getItem(key);
        if (previous) return previous;
      } catch (e) { /* try the next older key */  __DEV__ && console.warn('[store] suppressed error', e); }
    }
    return null;
  },
  setItem: (name: string, value: any) => jsonStorage.setItem(name, value),
  removeItem: (name: string) => jsonStorage.removeItem(name),
};

/** How many applied message identities are kept (years of bank messages). */
const LEDGER_CAP = 4000;

/**
 * v16 — the welcome/name/DOB/goals flow is gone. Strip its persisted keys
 * while carrying every real entity (transactions, wallets, cards…) forward.
 */
export function migrateFinancePersisted(persisted: any): any {
  const next: any = { ...(persisted ?? {}) };
  for (const key of [
    'isOnboarded', 'onboardingName', 'onboardingGoals', 'onboardingDob',
    'onboardingGender', 'completeOnboarding', 'updateOnboardingName',
  ]) {
    delete next[key];
  }
  if (!Array.isArray(next.wallets)) next.wallets = [];
  // v17 — SMS auto-capture (inbox + OTP follow-ups) is additive.
  if (!Array.isArray(next.smsInbox)) next.smsInbox = [];
  if (!Array.isArray(next.otpQuestions)) next.otpQuestions = [];
  // v18 — applied-identity ledger (cloud-mirrored, blocks second deductions).
  if (!Array.isArray(next.smsAppliedLedger)) next.smsAppliedLedger = [];
  return next;
}

/**
 * The cloud copy of one inbox entry: redacted, and deliberately missing the
 * things that stay on the phone — OTPs, card/account last-four and the raw
 * body. Long digit runs in the sender/merchant are masked too.
 */
/** The cloud history row: no body, no OTP, every long number masked. */
export function smsCloudRow(entry: SmsInboxEntry, userId?: string) {
  const mask = (v: string | null | undefined) =>
    (v ?? '').replace(/\d{4,}/g, '••••').slice(0, 120);
  return {
    id: entry.id,
    user_id: userId || null,
    identity: smsIdentity(entry.parsed),
    sender: mask(entry.parsed.sender),
    kind: entry.parsed.kind,
    amount_paise: entry.parsed.amountPaise,
    merchant: mask(entry.parsed.merchant),
    event_date: entry.parsed.eventDate,
    status: entry.status,
    source: entry.parsed.source,
    received_at: new Date(entry.parsed.receivedAt).toISOString(),
  };
}

/** Queue one redacted cloud-log row (never for OTP messages). */
function enqueueSmsCloudRow(entry: SmsInboxEntry | undefined, userId?: string) {
  if (!entry || entry.parsed.isOtp || entry.parsed.kind === 'otp') return;
  try {
    const { enqueue } = require('../../services/syncQueue');
    enqueue('sms_capture_log', 'create', smsCloudRow(entry, userId)).catch((e: Error) =>
      console.warn('[FinanceStore] sms log enqueue failed:', e.message));
  } catch (e) {
    console.warn('[FinanceStore] sms log unavailable:', e);
  }
}

export const useFinanceStore = create<FinanceState>()(
  persist(
    (set, get) => ({
      lastSyncedAt: null,
      notifications: [],
      payzappLoads: [],
      expectedIncomes: [],
      monthlyBudget: 0,
      categoryBudgets: [],
      transactions: [],
      cards: [],
      receivables: [],
      accounts: [],
      wallets: [],
      smsInbox: [],
      otpQuestions: [],
      smsAppliedLedger: [],
      rememberSmsIdentity: (parsed) => {
        const identity = smsIdentity(parsed);
        if (get().smsAppliedLedger.includes(identity)) return;
        set((s) => ({
          smsAppliedLedger: [...s.smsAppliedLedger, identity].slice(-LEDGER_CAP),
        }));
      },
      mergeSmsLedger: (identities) =>
        set((s) => {
          const known = new Set(s.smsAppliedLedger);
          const added: string[] = [];
          for (const identity of identities) {
            if (!identity || known.has(identity)) continue;
            known.add(identity);
            added.push(identity);
          }
          if (added.length === 0) return {};
          return { smsAppliedLedger: [...s.smsAppliedLedger, ...added].slice(-LEDGER_CAP) };
        }),
      smsKindHints: {},
      learnSmsKind: (templateKey, kind) =>
        set((state) => ({
          smsKindHints: { ...state.smsKindHints, [templateKey]: kind },
        })),
      smsCardHints: {},
      rememberSmsCard: (hintKey, cardId) =>
        set((state) => ({
          smsCardHints: { ...state.smsCardHints, [hintKey]: cardId },
        })),
      smsMerchantHints: {},
      learnSmsMerchant: (hintKey, name) =>
        set((state) => ({
          smsMerchantHints: { ...state.smsMerchantHints, [hintKey]: name },
        })),
      fixedExpenses: [],
      addTransaction: (tx, userId) => {
        const generatedId = Math.random().toString(36).substring(2, 9);
        const { date: txDate, ...rest } = tx as { date?: string } & typeof tx;
        const newTransaction: Transaction = {
          ...rest,
          id: generatedId,
          date: txDate || new Date().toISOString(),
        } as Transaction;
        set((state) => ({
          transactions: [newTransaction, ...state.transactions],
        }));
        enqFlush("transactions", "create", { ...newTransaction, user_id: userId || null });
        return generatedId;
      },
      editTransaction: (id, updated, userId) => {
        const prev = get().transactions.find((t) => t.id === id);
        set((state) => ({
          transactions: state.transactions.map((tx) =>
            tx.id === id ? { ...tx, ...updated } : tx
          ),
        }));
        // Full merged row (type/amount/category/date are NOT NULL): a
        // partial update whose cloud row is missing would otherwise
        // insert a skeleton and wedge the queue.
        const merged = get().transactions.find((t) => t.id === id);
        if (merged) {
          enqFlush("transactions", "update", { ...merged, user_id: userId || null });
        }
        // A wallet-paid expense already reduced its wallet: an edit moves the
        // wallet by the difference (or restores the old one and charges the
        // new one), so the wallet never drifts from its transactions.
        if (prev && merged && prev.type === 'expense') {
          const walletOf = (pm?: string) =>
            pm?.startsWith('wallet:')
              ? get().wallets.find((w) => w.name === pm.slice('wallet:'.length))
              : undefined;
          const oldWallet = walletOf(prev.paymentMode);
          const newWallet = walletOf(merged.paymentMode);
          if (oldWallet && newWallet && oldWallet.id === newWallet.id) {
            if (prev.amount !== merged.amount) {
              get().setWalletAmount(oldWallet.id, oldWallet.amount + prev.amount - merged.amount, userId);
            }
          } else {
            if (oldWallet) get().setWalletAmount(oldWallet.id, oldWallet.amount + prev.amount, userId);
            if (newWallet) get().setWalletAmount(newWallet.id, newWallet.amount - merged.amount, userId);
          }
        }
        // A fuel transaction and its fuel fill are two views of the same
        // purchase — editing one has to move the other, otherwise the
        // mileage and the spend no longer agree.
        if (prev) syncFuelFillFromTransaction(prev, updated, userId);
      },
      deleteTransaction: (id, userId) => {
        const prev = get().transactions.find((t) => t.id === id);
        set((state) => ({
          transactions: state.transactions.filter((tx) => tx.id !== id),
        }));
        enqFlush("transactions", "delete", { id, user_id: userId || null });
        // Deleting a wallet-paid expense gives its money back to the wallet.
        if (prev && prev.type === 'expense' && prev.paymentMode?.startsWith('wallet:')) {
          const wallet = get().wallets.find((w) => w.name === prev.paymentMode!.slice('wallet:'.length));
          if (wallet) get().setWalletAmount(wallet.id, wallet.amount + prev.amount, userId);
        }
        // The fuel fill goes with its transaction.
        if (prev) syncFuelFillFromTransaction(prev, null, userId);
      },
      editAccountBalance: (id, amount, userId) => {
        set((state) => ({
          accounts: state.accounts.map((acc) =>
            acc.id === id ? { ...acc, amount } : acc
          ),
        }));
        // Full row (title is NOT NULL): a partial update that misses the
        // cloud row would otherwise try to insert a title-less skeleton.
        const acc = get().accounts.find((a) => a.id === id);
        enqFlush("bank_accounts", "update", {
          id, amount, title: acc?.title ?? '', user_id: userId || null,
        });
      },
      seedWallets: (userId) => {
        const state = get();
        // Rows for providers that left the catalog are removed (and deleted
        // in the cloud) so they cannot linger in the Wallets section.
        const retired = state.wallets.filter((w) => RETIRED_WALLET_IDS.includes(w.id));
        const kept = state.wallets.filter((w) => !RETIRED_WALLET_IDS.includes(w.id));
        const existing = new Set(kept.map((w) => w.id));
        const missing = WALLET_PROVIDERS.filter((p) => !existing.has(p.id));
        if (retired.length === 0 && missing.length === 0) return;

        const rows: Wallet[] = missing.map((p) => ({ id: p.id, name: p.name, amount: 0 }));
        set({ wallets: [...kept, ...rows] });

        for (const w of retired) {
          enqFlush("wallets", "delete", { id: w.id, user_id: userId || null });
        }
        for (const w of rows) {
          enqFlush("wallets", "create", {
            id: w.id, name: w.name, amount: w.amount, user_id: userId || null,
          });
        }
      },
      addWallet: (name, userId) => {
        const trimmed = (name || '').trim();
        if (!trimmed) return;
        const id = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `wallet_${Date.now()}`;
        if (get().wallets.some((w) => w.id === id)) return;
        const wallet: Wallet = { id, name: trimmed, amount: 0 };
        set((s) => ({ wallets: [...s.wallets, wallet] }));
        enqFlush("wallets", "create", { ...wallet, user_id: userId || null });
      },
      setWalletAmount: (id, amount, userId) => {
        const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
        set((state) => ({
          wallets: state.wallets.map((w) => (w.id === id ? { ...w, amount: safe } : w)),
        }));
        const wallet = get().wallets.find((w) => w.id === id);
        enqFlush("wallets", "update", { id, amount: safe, name: wallet?.name ?? '', user_id: userId || null });
      },
      deleteWallet: (id, userId) => {
        set((state) => ({ wallets: state.wallets.filter((w) => w.id !== id) }));
        enqFlush("wallets", "delete", { id, user_id: userId || null });
      },
      addReceivable: (item, userId) => {
        // Advance credit held for this person + type (negative balance from an
        // earlier excess receive) offsets the new expense automatically: the
        // entry starts covered by however much credit it consumes, and the
        // credit rows shrink (or disappear when a pure credit row is used up).
        const existing = get().receivables;
        const wanted = Math.max(0, (item.amount || 0) - (item.paidAmount ?? 0));
        const plan = planCreditConsumption(existing, item.personName, item.type, wanted);
        const newPaid = (item.paidAmount ?? 0) + plan.applied;
        const derivedStatus: Receivable['status'] =
          item.amount > 0 && newPaid >= item.amount ? 'paid' : newPaid > 0 ? 'partial' : 'pending';
        const newItem: Receivable = {
          ...item,
          id: Math.random().toString(36).substring(2, 9),
          paidAmount: newPaid,
          status: plan.applied > 0 ? derivedStatus : (item.status ?? derivedStatus),
        };
        let next: Receivable[] = [newItem, ...existing];
        for (const step of plan.steps) {
          if (step.deleteRow) {
            next = next.filter((r) => r.id !== step.id);
          } else {
            next = next.map((r) =>
              r.id === step.id
                ? { ...r, paidAmount: step.newPaidAmount, status: step.newPaidAmount >= r.amount ? 'paid' : r.status }
                : r,
            );
          }
        }
        set({ receivables: next });
        enqueueReceivableRow('create', newItem, userId);
        const byId = new Map(next.map((r) => [r.id, r]));
        for (const step of plan.steps) {
          const row = byId.get(step.id);
          if (row) enqueueReceivableRow('update', row, userId);
          else enqFlush('receivables', 'delete', { id: step.id, user_id: userId || null });
          cancelReceivableAlarms(step.id);
        }
        return {
          id: newItem.id,
          appliedCredit: plan.applied,
          remainingCredit: personAdvanceCreditPaise(next, item.personName, item.type),
        };
      },
      editReceivable: (id, updated, userId) => {
        set((state) => ({
          receivables: state.receivables.map((rec) =>
            rec.id === id ? { ...rec, ...updated } : rec
          ),
        }));
        // Due date / amount / status changed — old alarms no longer apply.
        cancelReceivableAlarms(id);
        try {
          // Full merged row: a partial update whose cloud row is missing
          // would insert a skeleton violating NOT NULL constraints.
          const rec = get().receivables.find((r) => r.id === id);
          if (rec) {
            enqFlush("receivables", "update", {
              id, user_id: userId || null,
              person_name: rec.personName, amount: rec.amount,
              paid_amount: rec.paidAmount, due_date: rec.dueDate,
              note: rec.note ?? null, type: rec.type,
              status: rec.status ?? 'pending',
              cashback: receivableCashbackPaise(rec),
            });
          }
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      markReceivablePayment: (id, paymentAmount, userId) => {
        const rec = get().receivables.find((r) => r.id === id);
        if (!rec) return;
        // Deliberately uncapped: paying more than the remaining balance
        // pushes paidAmount past amount, and the excess becomes advance
        // credit (negative outstanding) that the next addReceivable for the
        // same person + type consumes automatically.
        const newPaid = (rec.paidAmount || 0) + paymentAmount;
        const newStatus = newPaid >= rec.amount ? 'paid' : 'partial';
        set((state) => ({
          receivables: state.receivables.map((r) =>
            r.id === id ? { ...r, paidAmount: newPaid, status: newStatus } : r
          ),
        }));
        // Single-entry receives belong in the receive log too (previously
        // only group receives were logged, so amounts entered per-entry
        // never showed up for that person). `unapplied` is the excess kept
        // as advance credit (negative balance); log entries are an audit
        // trail and are never deleted when credit is later consumed.
        get().addReceiveLog({
          personName: rec.personName,
          type: rec.type,
          amount: paymentAmount,
          unapplied: Math.max(0, newPaid - (rec.amount || 0)),
          breakdown: [
            {
              label: rec.note?.trim() || 'Entry',
              date: rec.dueDate,
              applied: Math.max(
                0,
                Math.min(paymentAmount, (rec.amount || 0) - (rec.paidAmount || 0)),
              ),
            },
          ],
        }, userId);
        // Collected (fully or partly) — stop the outstanding-amount alarms.
        cancelReceivableAlarms(id);
        try {
          enqFlush("receivables", "update", {
            id, user_id: userId || null,
            person_name: rec.personName, amount: rec.amount,
            paid_amount: newPaid, due_date: rec.dueDate,
            note: rec.note ?? null, type: rec.type, status: newStatus,
            cashback: receivableCashbackPaise(rec),
          });
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      deleteReceivable: (id, userId) => {
        set((state) => ({
          receivables: state.receivables.filter((rec) => rec.id !== id),
        }));
        cancelReceivableAlarms(id);
        enqFlush("receivables", "delete", { id, user_id: userId || null });
      },
      receiveForPerson: (personName, type, amountPaise, userId) => {
        const received = Math.max(0, Math.round(amountPaise || 0));
        const key = receivablePersonKey(personName);
        const existing = get().receivables;
        if (received <= 0) {
          return {
            applied: 0,
            creditPaise: 0,
            remainingCredit: personAdvanceCreditPaise(existing, personName, type),
            breakdown: [],
          };
        }
        const mine = existing.filter((r) => samePersonType(r, key, type));
        const plan = planGroupReceive(mine, received);

        let next: Receivable[] = [...existing];
        for (const u of plan.updates) {
          next = next.map((r) =>
            r.id === u.id ? { ...r, paidAmount: u.paidAmount, status: 'partial' as const } : r,
          );
        }
        for (const id of plan.deletes) {
          next = next.filter((r) => r.id !== id);
        }

        // Excess over the total outstanding is KEPT as advance credit (a
        // negative balance), never dropped: fold it into an existing credit
        // carrier for this person + type (preferring a pure credit row), or
        // create one (amount 0, paidAmount = credit). The next expense added
        // for this person + type consumes it via addReceivable.
        let creditCarrier: Receivable | null = null;
        let createdCreditRow: Receivable | null = null;
        if (plan.creditPaise > 0) {
          const carrier = next
            .filter((r) => samePersonType(r, key, type) && receivableCreditPaise(r) > 0)
            .sort((a, b) => {
              const pureA = (a.amount || 0) === 0 ? 0 : 1;
              const pureB = (b.amount || 0) === 0 ? 0 : 1;
              if (pureA !== pureB) return pureA - pureB;
              return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
            })[0];
          if (carrier) {
            next = next.map((r) =>
              r.id === carrier.id
                ? { ...r, paidAmount: (r.paidAmount || 0) + plan.creditPaise, status: 'paid' as const }
                : r,
            );
            creditCarrier = next.find((r) => r.id === carrier.id) ?? null;
          } else {
            createdCreditRow = {
              id: Math.random().toString(36).substring(2, 9),
              personName: (personName || '').trim(),
              amount: 0,
              paidAmount: plan.creditPaise,
              dueDate: new Date().toISOString(),
              note: 'Advance received (excess)',
              type,
              status: 'paid',
            };
            next = [createdCreditRow, ...next];
          }
        }

        set({ receivables: next });

        const byId = new Map(next.map((r) => [r.id, r]));
        for (const u of plan.updates) {
          const row = byId.get(u.id);
          if (row) enqueueReceivableRow('update', row, userId);
          cancelReceivableAlarms(u.id);
        }
        for (const id of plan.deletes) {
          enqFlush('receivables', 'delete', { id, user_id: userId || null });
          cancelReceivableAlarms(id);
        }
        if (createdCreditRow) enqueueReceivableRow('create', createdCreditRow, userId);
        else if (creditCarrier) enqueueReceivableRow('update', creditCarrier, userId);

        // Cloud-backed audit log (same as the old screen-side group receive);
        // `unapplied` now means "kept as advance credit", not dropped.
        get().addReceiveLog({
          personName: (personName || '').trim(),
          type,
          amount: received,
          unapplied: plan.creditPaise,
          breakdown: plan.breakdown,
        }, userId);

        return {
          applied: plan.applied,
          creditPaise: plan.creditPaise,
          remainingCredit: personAdvanceCreditPaise(next, personName, type),
          breakdown: plan.breakdown,
        };
      },
      receiveLog: [],
      addReceiveLog: (entry, userId) => {
        const logEntry: ReceiveLogEntry = {
          ...entry,
          id: Math.random().toString(36).substring(2, 9),
          date: new Date().toISOString(),
        };
        // No local cap anymore: the cloud table is the durable copy and the
        // union merge on pull restores anything missing locally. Entries
        // are small audit rows, like transactions.
        set((state) => ({ receiveLog: [logEntry, ...state.receiveLog] }));
        // Cloud backup through the offline-first sync queue (create →
        // upsert on id; retries until acked, never dropped).
        enqFlush('receive_logs', 'create', receiveLogToRow(logEntry, userId));
      },
      // Local-only clear: cloud rows are untouched, so the next pull's
      // union merge restores the backed-up log. The log is append-only.
      clearReceiveLog: () => set({ receiveLog: [] }),
      markFixedExpensePaid: (id, userId) => {
        const currentExp = get().fixedExpenses.find((f) => f.id === id);
        if (!currentExp) return;
        get().payFixedExpenseWithAmount(id, currentExp.amount, userId);
      },
      payFixedExpenseWithAmount: (id, amountPaise, userId) => {
        const currentExp = get().fixedExpenses.find((f) => f.id === id);
        if (!currentExp) return;

        const now = new Date();
        // An expense that hasn't started yet (startsOn in the future) cannot
        // be paid — it is not due.
        if (currentExp.startsOn && istDateKey() < currentExp.startsOn.slice(0, 10)) return;
        const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        if (currentExp.lastPaidMonth === currentMonthStr) return;

        const paidAmount = Math.max(0, Math.round(amountPaise || 0));
        if (paidAmount <= 0) return;

        const currentDueDate = new Date(currentExp.dueDate);
        // Last-day-of-month expenses (billingDay 31 convention) roll to the
        // actual last day of the following month — never the 30th/28th.
        const nextDueDate =
          currentExp.billingDay === 31
            ? new Date(currentDueDate.getFullYear(), currentDueDate.getMonth() + 2, 0)
            : new Date(
                currentDueDate.getFullYear(),
                currentDueDate.getMonth() + 1,
                currentDueDate.getDate()
              );

        const generatedTxId = Math.random().toString(36).substring(2, 9);
        const newTransaction: Transaction = {
          id: generatedTxId,
          type: 'fixed_expense',
          amount: paidAmount,
          currency: 'INR',
          date: new Date().toISOString(),
          category: currentExp.category,
          notes: `${currentExp.name} — Paid`,
          source: 'manual',
        };

        const updatedExpense: FixedExpense = {
          ...currentExp,
          amount: paidAmount,
          lastPaidMonth: currentMonthStr,
          dueDate: nextDueDate.toISOString(),
        };

        set((state) => ({
          transactions: [newTransaction, ...state.transactions],
          fixedExpenses: state.fixedExpenses.map((f) => (f.id === id ? updatedExpense : f)),
        }));

        try {
          enqFlush('transactions', 'create', { ...newTransaction, user_id: userId || null });
          // Full-row upsert (see fixedExpenseRow): a partial update wedges the
          // queue forever when the cloud row is missing.
          enqFlush('fixed_expenses', 'create', fixedExpenseRow(updatedExpense, userId));
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      markNotificationRead: (id) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        }));
      },
      addNotification: (title, body) => {
        set((state) => ({
          notifications: [
            {
              id: Math.random().toString(36).substring(2, 9),
              title,
              body,
              date: new Date().toISOString(),
              read: false,
            },
            ...state.notifications,
          ],
        }));
      },
      markAllNotificationsRead: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        }));
      },
      clearNotifications: () => {
        set({ notifications: [] });
      },
      addPayzappLoad: (amount) => {
        const id = Math.random().toString(36).substring(2, 9);
        const newLoad = {
          id,
          amount,
          date: new Date().toISOString(),
        };

        const newTx: Transaction = {
          id: Math.random().toString(36).substring(2, 9),
          type: 'fixed_expense',
          amount,
          currency: 'INR',
          date: new Date().toISOString(),
          category: 'wallet loads',
          notes: `Payzapp Wallet Load`,
          source: 'manual',
        };

        set((state) => ({
          payzappLoads: [newLoad, ...state.payzappLoads],
          transactions: [newTx, ...state.transactions],
          notifications: [
            {
              id: Math.random().toString(36).substring(2, 9),
              title: 'Payzapp Load Updated',
              body: `Successfully loaded ₹${(amount / 100).toLocaleString('en-IN')}. Current total this month: ₹${(([newLoad, ...state.payzappLoads].reduce((sum, item) => sum + item.amount, 0)) / 100).toLocaleString('en-IN')}/₹40,000`,
              date: new Date().toISOString(),
              read: false,
            },
            ...state.notifications,
          ]
        }));

        try {
          enqFlush("payzapp_loads", "create", { id, user_id: null, amount, date: newLoad.date });
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      editPayzappLoad: (id, amount) => {
        set((state) => ({
          payzappLoads: state.payzappLoads.map((load) =>
            load.id === id ? { ...load, amount } : load
          ),
        }));
      },
      resetPayzappLoadsIfNewMonth: () => {
        const state = get();
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const lastLoad = state.payzappLoads[0];
        if (lastLoad) {
          const lastLoadDate = new Date(lastLoad.date);
          const lastLoadMonth = `${lastLoadDate.getFullYear()}-${String(lastLoadDate.getMonth() + 1).padStart(2, '0')}`;
          if (lastLoadMonth !== currentMonth) {
            set({ payzappLoads: [] });
          }
        }
      },
      editCard: (id, updated, userId) => {
        set((state) => ({
          cards: state.cards.map((c) => (c.id === id ? { ...c, ...updated } : c)),
        }));
        try {
          // The FULL row is queued, not just the changed fields: the sync queue
          // falls back to an upsert when the cloud has no such row yet, and an
          // upsert needs every NOT NULL column.
          const merged = { ...get().cards.find((c) => c.id === id), ...updated } as CreditCard;
          enqFlush("credit_cards", "update", cardToRow(merged, userId));
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      addCard: (cardData, userId) => {
        const newCard: CreditCard = {
          ...cardData,
          id: Math.random().toString(36).substring(2, 9),
        };
        set((state) => ({ cards: [...state.cards, newCard] }));
        try {
          enqFlush("credit_cards", "create", cardToRow(newCard, userId));
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      deleteCard: (id, userId) => {
        set((state) => ({ cards: state.cards.filter((c) => c.id !== id) }));
        enqFlush("credit_cards", "delete", { id, user_id: userId || null });
      },
      markCardBillPaid: (id, paymentAmount, userId) => {
        const card = get().cards.find((c) => c.id === id);
        if (!card) return;

        const billAmt = cardBillNumbers(card).bill;
        const paidAmt = cardBillNumbers(card).paid + paymentAmount;
        const billLeft = Math.max(0, billAmt - paidAmt);

        if (billLeft <= 0) {
          const billingDay = card.billingDay;

          // Next due date = the next occurrence of the billing day strictly
          // after today. (Old logic did currentDue + 1 month, which could
          // land on the month-after-next when the bill was paid right after
          // the due date passed — e.g. paid on the 1st for a 25th due.)
          // A billing day of 31 is clamped to the last day of a short month.
          const today = new Date();
          const nextDueDate = nextCardDueDate(billingDay, today);

          const generatedTxId = Math.random().toString(36).substring(2, 9);
          // Only log a credit_card_bill transaction when there was an actual
          // bill to pay — a ₹0 "Bill Paid" row is noise.
          const newTransaction: Transaction | null = billAmt > 0 ? {
            id: generatedTxId,
            type: 'credit_card_bill',
            amount: billAmt,
            currency: 'INR',
            date: new Date().toISOString(),
            category: 'Credit Card Bill',
            notes: `${card.name} — Bill Paid`,
            source: 'manual',
            linkedCardId: card.id,
          } : null;

          set((state) => ({
            cards: state.cards.map((c) =>
              c.id === id
                ? { ...c, dueDate: nextDueDate.toISOString(), billAmount: 0, paidAmount: 0, balance: 0, currentOutstanding: 0 }
                : c
            ),
            transactions: newTransaction ? [newTransaction, ...state.transactions] : state.transactions,
          }));

          if (newTransaction) {
            enqFlush('transactions', 'create', {
              id: generatedTxId, type: 'credit_card_bill', amount: billAmt,
              currency: 'INR', date: new Date().toISOString(),
              category: 'Credit Card Bill', notes: `${card.name} — Bill Paid`,
              source: 'manual', user_id: userId || null, linked_card_id: card.id,
            });
          }
          // The full row again — the queue can fall back to an upsert when the
          // cloud does not know this card yet.
          const paidCard = get().cards.find((c) => c.id === id) as CreditCard;
          enqFlush('credit_cards', 'update', cardToRow(paidCard, userId));
        } else {
          set((state) => ({
            cards: state.cards.map((c) =>
              c.id === id ? { ...c, paidAmount: paidAmt } : c
            ),
          }));

          const partialCard = get().cards.find((c) => c.id === id) as CreditCard;
          enqFlush('credit_cards', 'update', cardToRow(partialCard, userId));
        }
      },
      rollCardDueDates: (userId) => {
        const now = new Date();
        const updates: CreditCard[] = [];
        const cards = get().cards.map((card) => {
          const dueDate = rolledCardDueDate(card, now);
          if (!dueDate) return card;
          const updated = { ...card, dueDate };
          updates.push(updated);
          return updated;
        });
        if (updates.length === 0) return;
        set({ cards });
        try {
          for (const card of updates) enqFlush('credit_cards', 'update', cardToRow(card, userId));
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      getTotalBalance: () => {
        // Wallets are cash too — they count towards the liquid balance and
        // the net worth everywhere the bank balance is used.
        const accounts = get().accounts.reduce((acc, account) => acc + account.amount, 0);
        const wallets = get().wallets.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
        return accounts + wallets;
      },
      getWalletTotal: () => {
        return get().wallets.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
      },
      getMonthlyExpenses: () => {
        const txs = get().transactions;
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const excluded = new Set([
          'rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load',
          ...get().fixedExpenses.map((f) => f.name.toLowerCase()),
        ]);
        const monthTxs = txs.filter(
          (tx) =>
            new Date(tx.date) >= startOfMonth &&
            (tx.type === 'expense' || tx.type === 'fuel_purchase' || tx.type === 'vehicle_service') &&
            !excluded.has(tx.category.toLowerCase())
        );
        let total = monthTxs.reduce((acc, tx) => acc + tx.amount, 0);

        const fuelTxAmount = monthTxs
          .filter((tx) => tx.type === 'fuel_purchase')
          .reduce((acc, tx) => acc + tx.amount, 0);
        try {
          const { useGarageStore } = require('../../modules/garage/store');
          const fills: Array<{ date: string; amount: number }> = useGarageStore.getState().fills;
          const fuelFillAmount = fills
            .filter((f) => new Date(f.date) >= startOfMonth)
            .reduce((sum, f) => sum + f.amount, 0);
          if (fuelFillAmount > fuelTxAmount) {
            total += fuelFillAmount - fuelTxAmount;
          }
        } catch (e) { console.warn('[FinanceStore] fuel helper failed:', e); }

        return total;
      },
      getMonthlyIncome: () => {
        const txs = get().transactions;
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        return txs
          .filter((tx) => new Date(tx.date) >= startOfMonth && tx.type === 'income')
          .reduce((acc, tx) => acc + tx.amount, 0);
      },
      unmarkFixedExpensePaid: (id, userId) => {
        const current = get().fixedExpenses.find((f) => f.id === id);
        if (!current) return;
        const currentDueDate = new Date(current.dueDate);
        const prevDue = current.billingDay === 31
          ? new Date(currentDueDate.getFullYear(), currentDueDate.getMonth(), 0)
          : new Date(
              currentDueDate.getFullYear(),
              currentDueDate.getMonth() - 1,
              currentDueDate.getDate()
            );
        const updated: FixedExpense = {
          ...current,
          lastPaidMonth: '',
          dueDate: prevDue.toISOString(),
        };
        set((state) => ({
          fixedExpenses: state.fixedExpenses.map((f) => (f.id === id ? updated : f)),
        }));
        try {
          // Full-row upsert so a missing cloud row can always be recreated.
          enqFlush("fixed_expenses", "create", fixedExpenseRow(updated, userId));
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      addExpectedIncome: (item, userId) => {
        const id = `expinc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const newItem = { ...item, id };
        set((state) => ({ expectedIncomes: [...state.expectedIncomes, newItem] }));
        try {
          enqFlush("expected_incomes", "create", {
            id, user_id: userId || null, name: newItem.name, amount: newItem.amount,
            notes: newItem.notes ?? null, date: newItem.date,
          });
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      editExpectedIncome: (id, updated, userId) => {
        set((state) => ({
          expectedIncomes: state.expectedIncomes.map((ei) =>
            ei.id === id ? { ...ei, ...updated } : ei
          ),
        }));
        try {
          const item = get().expectedIncomes.find((ei) => ei.id === id);
          if (item) {
            enqFlush("expected_incomes", "update", {
              id, user_id: userId || null, name: item.name, amount: item.amount,
              notes: item.notes ?? null, date: item.date,
            });
          }
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      deleteExpectedIncome: (id, userId) => {
        set((state) => ({ expectedIncomes: state.expectedIncomes.filter((ei) => ei.id !== id) }));
        enqFlush("expected_incomes", "delete", { id, user_id: userId || null });
      },
      setMonthlyBudget: (amount, userId) => {
        set({ monthlyBudget: amount });
        try {
          enqFlush("user_settings", "create", { user_id: userId || null, monthly_budget: amount });
        } catch (e) { console.warn('[FinanceStore] sync failed:', e); }
      },
      setLastSyncedAt: (ts) => set({ lastSyncedAt: ts }),
      setCategoryBudget: (category, amountPaise, userId) => {
        const trimmed = (category || '').trim();
        if (!trimmed) return;
        set((state) => {
          const existing = state.categoryBudgets.find((c) => c.category === trimmed);
          if (existing) {
            return {
              categoryBudgets: state.categoryBudgets.map((c) =>
                c.category === trimmed ? { ...c, amountPaise } : c
              ),
            };
          }
          return {
            categoryBudgets: [
              ...state.categoryBudgets,
              {
                id: Math.random().toString(36).substring(2, 9),
                category: trimmed,
                amountPaise,
              },
            ],
          };
        });
        try {
          const item = get().categoryBudgets.find((c) => c.category === trimmed);
          if (item) {
            enqFlush("category_budgets", "create", {
              id: item.id, user_id: userId || null,
              category: item.category, amount_paise: item.amountPaise,
            });
          }
        } catch (e) { console.warn('[FinanceStore] category budget sync failed:', e); }
      },
      deleteCategoryBudget: (category, userId) => {
        const trimmed = (category || '').trim();
        const existing = get().categoryBudgets.find((c) => c.category === trimmed);
        set((state) => ({
          categoryBudgets: state.categoryBudgets.filter((c) => c.category !== trimmed),
        }));
        if (existing) {
          try {
            enqFlush("category_budgets", "delete", {
              id: existing.id,
              user_id: userId || null,
            });
          } catch (e) { console.warn('[FinanceStore] category budget sync failed:', e); }
        }
      },
      getCategoryBudgetFor: (category) =>
        get().categoryBudgets.find((c) => c.category === category),

      // ── SMS auto-capture ────────────────────────────────────────────────
      ingestCapturedSms: (messages, otpAnswers = [], userId) => {
        const state = get();
        const parsed = messages
          .map((m) => asMilkDelivery(applySmsMerchantHint(parseCardSms(m), state.smsMerchantHints)))
          .sort((a, b) => a.receivedAt - b.receivedAt);

        // Two copies of ONE event can arrive minutes apart across channels
        // (SMS + bank notification, or the SMS receiver + the inbox scan).
        // Inside one channel, identical text is a real second payment unless
        // it lands at the same instant: banks send the same "₹500 credited"
        // text three times for three payments.
        //
        // References are normalized first: the bank masks the middle of its
        // own ref ("Q•••2491"), so "Q2491" must still equal "Q...2491".
        const refKey = (ref?: string | null) =>
          (ref ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const sameRef = (a: ParsedCardSms, b: ParsedCardSms) => {
          const ra = refKey(a.refId);
          const rb = refKey(b.refId);
          if (!ra || !rb) return false;
          if (ra === rb) return true;
          // A masked/partial ref is still the same ref when the visible tail
          // matches ("Q2491" vs "Q2491AB12").
          return ra.length >= 4 && rb.length >= 4 && (ra.endsWith(rb) || rb.endsWith(ra));
        };
        // A payment platform is one of the three voices of one payment
        // (platform + bank + card issuer) - see isEchoCopy.
        const PLATFORM = /\b(phonepe|phone\s*pe|gpay|google\s*pay|paytm|amazon\s*pay|bhim|razorpay|cred|jupiter|navi)\b/i;
        const normMerchant = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        /**
         * One payment reported by three different senders: the platform, the
         * bank and the card issuer each quote THEIR OWN reference, so a ref
         * mismatch alone cannot mean "two payments" for this pair.
         * Conservative: different senders, same amount (checked by the
         * caller), same payee (or one of them is a platform / has no payee),
         * and within five minutes.
         */
        const isEchoCopy = (a: ParsedCardSms, b: ParsedCardSms) => {
          if (a.sender.trim().toLowerCase() === b.sender.trim().toLowerCase()) return false;
          if (Math.abs(a.receivedAt - b.receivedAt) > 5 * 60_000) return false;
          // The milk notification is its own row - it links to the real
          // payment later (applyMilkDelivery), it is never absorbed by it.
          if (
            isSidsFarmDelivery(a.sender, a.redactedBody) ||
            isSidsFarmDelivery(b.sender, b.redactedBody)
          ) {
            return false;
          }
          const ma = normMerchant(a.merchant);
          const mb = normMerchant(b.merchant);
          const platform =
            PLATFORM.test(`${a.sender} ${a.redactedBody}`) ||
            PLATFORM.test(`${b.sender} ${b.redactedBody}`);
          if (ma && mb) return ma === mb; // one payee, several voices
          return platform; // only the platform copy may arrive without a payee
        };
        const isRepeatOf = (a: ParsedCardSms, b: ParsedCardSms) => {
          const crossChannel = a.source !== b.source;
          // An email alert for one payment can land hours away from the SMS
          // copy (the Gmail sync runs on a cron), so cross-channel copies get
          // a wider window; same-channel copies keep the tight one.
          const crossWindow =
            a.source === 'email' || b.source === 'email' ? 6 * 60 * 60_000 : 10 * 60_000;
          // An explicit bank/UPI reference is the event's identity: the same
          // ref is one event, different refs are different events (three
          // identical ₹500 payments carry three refs), whatever the channel
          // or the time. Email and SMS quote different ref formats for the
          // same payment, so a cross-channel pair still compares the rest.
          if (a.refId && b.refId) {
            if (sameRef(a, b)) return true;
            if (!crossChannel && !isEchoCopy(a, b)) return false;
          }
          if (a.kind !== b.kind) return false;
          if ((a.amountPaise ?? null) !== (b.amountPaise ?? null)) return false;
          const echo = isEchoCopy(a, b);
          // A conflict only exists within the same identifier kind: the bank
          // copy carries an A/c and the card copy a card number for the SAME
          // payment, while the platform copy may carry neither.
          if (a.cardLast4 && b.cardLast4 && a.cardLast4 !== b.cardLast4) return false;
          if (a.accountLast4 && b.accountLast4 && a.accountLast4 !== b.accountLast4) return false;
          const na = a.cardLast4 ?? a.accountLast4 ?? null;
          const nb = b.cardLast4 ?? b.accountLast4 ?? null;
          // One copy names an instrument, the other names none: an echo voice
          // or an SMS + email pair can still be the same payment. A milk
          // delivery is never absorbed by the payment that bought it.
          const milkCopy =
            isSidsFarmDelivery(a.sender, a.redactedBody) ||
            isSidsFarmDelivery(b.sender, b.redactedBody);
          if ((na === null) !== (nb === null) && !echo && !(crossChannel && !milkCopy)) return false;
          const delta = Math.abs(a.receivedAt - b.receivedAt);
          if (Boolean(a.refId) !== Boolean(b.refId)) {
            // A ref-bearing alert and its companion copy (BBPS credit, issuer
            // echo): the amount and card agree and they land within minutes.
            return delta < (crossChannel ? crossWindow : 10 * 60_000);
          }
          if (a.eventDate !== b.eventDate) return false;
          // Same-channel copies normally have to land at the same instant
          // (three identical payments stay three events). The three voices of
          // ONE payment arrive seconds apart from different senders - the
          // echo window covers them.
          return delta < (crossChannel ? crossWindow : echo ? 5 * 60_000 : 2_000);
        };

        // Each existing copy absorbs at most one incoming copy, so a batch of
        // three identical messages against one known entry keeps two.
        // Exception: a repeated bill reminder is the SAME bill (banks send
        // several before the due date) and never becomes a second row.
        const sameBill = (a: ParsedCardSms, b: ParsedCardSms) =>
          a.kind === 'statement' &&
          b.kind === 'statement' &&
          (a.cardLast4 ?? a.accountLast4) != null &&
          (a.cardLast4 ?? a.accountLast4) === (b.cardLast4 ?? b.accountLast4) &&
          a.dueDate != null &&
          a.dueDate === b.dueDate &&
          a.billAmountPaise != null &&
          a.billAmountPaise === b.billAmountPaise;
        // One payment, several voices (platform + bank + card): the kept row
        // is enriched with the identifiers the later copies carry (the card
        // number, the payee) instead of only dropping them.
        const enrich = new Map<string, ParsedCardSms>();
        const mergeCopy = (a: ParsedCardSms, b: ParsedCardSms): ParsedCardSms => {
          const merged: ParsedCardSms = {
            ...a,
            issuer: a.issuer ?? b.issuer,
            bankKey: a.bankKey ?? b.bankKey,
            cardLast4: a.cardLast4 ?? b.cardLast4,
            accountLast4: a.accountLast4 ?? b.accountLast4,
            merchant: a.merchant ?? b.merchant,
            refId: a.refId ?? b.refId,
            amountPaise: a.amountPaise ?? b.amountPaise,
          };
          return JSON.stringify(merged) === JSON.stringify(a) ? a : merged;
        };
        // Rows persisted BEFORE these rules existed can already be duplicated
        // (the same ref twice, or an SMS + email pair). Collapse them on the
        // next ingest so the review list cleans itself up. Only unresolved
        // rows move, and only when they are provably one event: the same
        // reference, or a cross-channel copy with the same amount, day, kind
        // and payee.
        const isUnresolved = (e: SmsInboxEntry) =>
          e.status === 'pending' || e.status === 'needs_review';
        const isSameEvent = (a: ParsedCardSms, b: ParsedCardSms) => {
          if (sameRef(a, b)) return true;
          if (a.source === b.source) return false;
          const ma = normMerchant(a.merchant);
          const mb = normMerchant(b.merchant);
          return (
            a.kind === b.kind &&
            a.amountPaise != null &&
            a.amountPaise === b.amountPaise &&
            a.eventDate === b.eventDate &&
            (!ma || !mb || ma === mb || ma.includes(mb) || mb.includes(ma))
          );
        };
        const baseInbox: SmsInboxEntry[] = [];
        for (const e of state.smsInbox) {
          if (!isUnresolved(e)) {
            baseInbox.push(e);
            continue;
          }
          const idx = baseInbox.findIndex(
            (k) => isUnresolved(k) && isSameEvent(k.parsed, e.parsed),
          );
          if (idx < 0) {
            baseInbox.push(e);
            continue;
          }
          const kept = baseInbox[idx];
          const mergedParsed = mergeCopy(kept.parsed, e.parsed);
          baseInbox[idx] = {
            ...kept,
            ...(mergedParsed === kept.parsed ? {} : { parsed: mergedParsed }),
            // The merged row's id may be the one a notification points at.
            mergedIds: Array.from(new Set([...(kept.mergedIds ?? []), ...(e.mergedIds ?? []), e.id])),
          };
        }
        const known = baseInbox.map((e) => e.parsed);
        const fresh: ParsedCardSms[] = [];
        const freshEntries: SmsInboxEntry[] = [];
        /** Copies absorbed into a kept row: their ids stay searchable. */
        const absorbedIds = new Map<string, string[]>();
        const appliedLedger = new Set(get().smsAppliedLedger);
        const knownIds: Array<string | null> = baseInbox.map((e) => e.id);
        for (const p of parsed) {
          // Already applied or ignored once (possibly before an APK update or
          // a reinstall): a recovered copy must never be deducted again.
          if (appliedLedger.has(smsIdentity(p))) continue;
          if (known.some((e) => sameBill(e, p))) continue;
          // A message quoting the same bank ref is the SAME payment (bank +
          // card issuer + BBPS all quote it) and never consumes the entry:
          // three payments carry three refs and stay three events.
          if (known.some((e) => sameRef(e, p))) continue;
          // Otherwise match the closest copy in time and consume it, so a
          // batch of identical messages against one entry keeps the extras.
          let match = -1;
          let matchDelta = Number.POSITIVE_INFINITY;
          known.forEach((e, i) => {
            if (!isRepeatOf(e, p)) return;
            const delta = Math.abs(e.receivedAt - p.receivedAt);
            if (delta < matchDelta) {
              matchDelta = delta;
              match = i;
            }
          });
          if (match >= 0) {
            const keptId = knownIds[match];
            const kept = known[match];
            if (keptId && kept) {
              // A notification may point at the absorbed copy's id.
              absorbedIds.set(
                keptId,
                Array.from(new Set([...(absorbedIds.get(keptId) ?? []), p.id])),
              );
              const mergedCopy = mergeCopy(kept, p);
              if (mergedCopy !== kept) {
                // The copy learned something (the card number): keep it in
                // the list so the third voice merges into the same row too.
                enrich.set(keptId, mergedCopy);
                known[match] = mergedCopy;
                continue;
              }
            }
            known.splice(match, 1);
            knownIds.splice(match, 1);
            continue;
          }
          known.push(p);
          knownIds.push(p.id);
          fresh.push(p);
          freshEntries.push({
            id: p.id,
            fingerprint: smsFingerprint(p),
            parsed: p,
            status: 'pending',
            createdAt: new Date().toISOString(),
          });
        }
        const inboxCleaned =
          baseInbox.length !== state.smsInbox.length ||
          baseInbox.some((e, i) => e !== state.smsInbox[i]);
        if (freshEntries.length === 0 && otpAnswers.length === 0 && enrich.size === 0 && !inboxCleaned) return 0;

        const allParsed = [...baseInbox.map((e) => e.parsed), ...fresh];
        let questions = [...state.otpQuestions];

        // A new transaction OTP with no captured transaction becomes a question.
        for (const p of fresh) {
          if (!isTransactionOtp(p)) continue;
          if (questions.some((q) => q.id === p.id)) continue;
          if (allParsed.some((e) => otpMatchesEvent(p, e))) continue;
          questions.push(makeOtpQuestion(p));
        }

        // A later transaction alert resolves an open question - and one
        // already answered "yes" from the reminder: the payment message is
        // the real row, the OTP was only a stand-in.
        questions = questions.map((q) => {
          if (q.status !== 'open' && q.status !== 'answered') return q;
          const otp = allParsed.find((p) => p.id === q.id);
          const match = otp ? allParsed.find((e) => otpMatchesEvent(otp, e)) : undefined;
          return match ? { ...q, status: 'resolved', resolvedBy: match.id } : q;
        });

        // Answers given from the OTP reminder notification (native side) are
        // applied last: a question already resolved by a captured transaction
        // needs no answer, and one that exists gets the full card details.
        for (const ans of otpAnswers) {
          const idx = questions.findIndex((q) => q.id === ans.id);
          if (idx >= 0) {
            if (questions[idx].status === 'resolved') continue;
            questions[idx] = {
              ...questions[idx],
              answer: ans.answer,
              answeredAt: Date.now(),
              status: ans.answer === 'yes' ? 'answered' : 'resolved',
            };
            continue;
          }
          const otp = allParsed.find((p) => p.id === ans.id);
          if (otp && allParsed.some((e) => otpMatchesEvent(otp, e))) continue;
          questions.push({
            id: ans.id,
            issuer: otp?.issuer ?? null,
            bankKey: otp?.bankKey ?? null,
            cardLast4: otp?.cardLast4 ?? null,
            at: otp?.receivedAt ?? Date.now(),
            status: ans.answer === 'yes' ? 'answered' : 'resolved',
            answer: ans.answer,
            answeredAt: Date.now(),
          });
        }

        // Pending entries are never dropped by the cap below: the inbox is a
        // review log, and silently losing an un-reviewed message is worse
        // than a longer queue.
        // The kept copy picks up what the later voices knew (the card number)
        // and the ids they arrived under (a notification may carry one).
        const inboxBase = baseInbox.map((e) => {
          const parsedCopy = enrich.get(e.id);
          const absorbed = absorbedIds.get(e.id);
          if (!parsedCopy && !absorbed) return e;
          return {
            ...e,
            ...(parsedCopy ? { parsed: parsedCopy } : {}),
            ...(absorbed
              ? { mergedIds: Array.from(new Set([...(e.mergedIds ?? []), ...absorbed])) }
              : {}),
          };
        });
        const freshFinal = enrich.size
          ? freshEntries.map((e) => {
              const parsedCopy = enrich.get(e.id);
              return parsedCopy ? { ...e, parsed: parsedCopy } : e;
            })
          : freshEntries;
        const merged = [...inboxBase, ...freshFinal];
        let inbox = merged;
        if (merged.length > 400) {
          let excess = merged.length - 400;
          inbox = merged.filter((e) => {
            if (excess <= 0) return true;
            if (e.status === 'pending' || e.status === 'needs_review') return true;
            excess -= 1;
            return false;
          });
        }
        // An OTP draft row ("did the payment go through?") is a stand-in: once
        // the real payment alert resolves its question, only the payment row
        // stays - the OTP is merged into it, never reviewed twice.
        const resolvedQuestionIds = new Set(
          questions.filter((q) => q.status === 'resolved').map((q) => q.id),
        );
        inbox = inbox.filter(
          (e) =>
            !(
              e.id.startsWith('otp_') &&
              resolvedQuestionIds.has(e.id.slice(4)) &&
              (e.status === 'pending' || e.status === 'needs_review')
            ),
        );
        set({
          smsInbox: inbox,
          otpQuestions: questions,
        });

        // A native "Yes" answer means the payment went through but no alert
        // was captured: open the review row so the amount can be filled in.
        for (const ans of otpAnswers) {
          if (ans.answer !== 'yes') continue;
          const q = get().otpQuestions.find((x) => x.id === ans.id);
          if (q?.status === 'answered') get().answerOtpQuestion(ans.id, 'yes');
        }

        // Confirmation first: nothing applies itself. Every capture (milk,
        // payments, spends) waits in "To review" until the user confirms it
        // in the sheet, where it also shows what will be applied and where.
        // HP Pay / HPCL payments additionally wait for the fuel review
        // (litres from the last rate).
        for (const entry of freshEntries) {
          if (isHpPayFuelPayment(entry.parsed)) {
            set((s) => ({
              smsInbox: s.smsInbox.map((e) =>
                e.id === entry.id
                  ? { ...e, status: 'needs_review', note: 'Fuel · review litres' }
                  : e,
              ),
            }));
          }
        }
        // Mirror this batch to the cloud log (redacted, no OTPs). Later status
        // changes enqueue their own update for the same row.
        for (const entry of freshEntries) {
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === entry.id), userId);
        }
        return freshEntries.length;
      },

      applySmsEntry: (id, patch, userId) => {
        const entry = get().smsInbox.find((e) => e.id === id);
        if (!entry || entry.status === 'applied' || entry.status === 'ignored') {
          return { ok: false, reason: 'This message was already reviewed.' };
        }

        // Another copy of this very message (same ref, other channel or an
        // earlier install) was already applied: applying again would deduct
        // the card twice.
        if (get().smsAppliedLedger.includes(smsIdentity(entry.parsed))) {
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id ? { ...e, status: 'ignored', note: 'Already applied' } : e),
          }));
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true, note: 'Already applied earlier' };
        }

        // A wallet target: a balance alert sets the reported balance, a spend
        // or credit moves the wallet and logs the transaction.
        if (patch?.walletId) {
          const wallet = get().wallets.find((w) => w.id === patch.walletId);
          if (!wallet) return { ok: false, reason: 'That wallet no longer exists.' };
          const kindNow = patch.kind ?? entry.parsed.kind;
          const previousWalletAmount = wallet.amount;
          let transactionId: string | undefined;
          if (kindNow === 'balance') {
            const balancePaise =
              patch.amountPaise ?? entry.parsed.availableBalancePaise ?? entry.parsed.amountPaise ?? 0;
            if (balancePaise < 0) return { ok: false, reason: 'Enter a valid balance.' };
            get().setWalletAmount(wallet.id, balancePaise, userId);
          } else {
            const amountPaise = patch.amountPaise ?? entry.parsed.amountPaise ?? 0;
            if (amountPaise <= 0) return { ok: false, reason: 'Enter a valid amount.' };
            const isCredit = kindNow === 'credit' || kindNow === 'refund';
            get().setWalletAmount(
              wallet.id,
              isCredit ? wallet.amount + amountPaise : Math.max(0, wallet.amount - amountPaise),
              userId,
            );
            const merchant = patch?.merchant !== undefined ? patch.merchant : entry.parsed.merchant;
            transactionId = get().addTransaction(
              {
                type: isCredit ? 'income' : 'expense',
                amount: amountPaise,
                currency: 'INR',
                date: new Date(entry.parsed.receivedAt).toISOString(),
                category:
                  patch?.category?.trim() ||
                  (learnedCategory(merchant ?? '', get().transactions, isCredit ? 'income' : 'expense') ??
                    autoDetectCategory(merchant ?? entry.parsed.redactedBody, isCredit ? 'income' : 'expense')),
                notes: `${merchant ?? 'Wallet transaction'}${entry.parsed.refId ? ` — Ref ${entry.parsed.refId}` : ' — SMS'}`,
                source: 'manual',
                paymentMode: `wallet:${wallet.name}`,
              },
              userId,
            );
          }
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? {
                    ...e,
                    status: 'applied',
                    note: `Wallet · ${wallet.name}`,
                    applied: { walletId: wallet.id, previousWalletAmount, transactionId },
                  }
                : e),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }

        // A credit that isn't from someone in the list (refund, cashback,
        // random transfer): the money goes into the chosen bank account and
        // stays out of the lent / borrowed ledger.
        if (patch?.creditAccountId) {
          const amountPaise = patch.amountPaise ?? entry.parsed.amountPaise ?? 0;
          const acc = get().accounts.find((a) => a.id === patch.creditAccountId);
          if (!acc) return { ok: false, reason: 'That bank account no longer exists.' };
          if (amountPaise <= 0) return { ok: false, reason: 'Enter a valid amount.' };
          const previousAccountAmount = acc.amount;
          get().editAccountBalance(acc.id, acc.amount + amountPaise, userId);
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? {
                    ...e,
                    status: 'applied',
                    note: `Credited · ${acc.title}`,
                    applied: { accountId: acc.id, previousAccountAmount },
                  }
                : e),
            otpQuestions: resolveOtpDraft(s.otpQuestions, id),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }

        // Money received back from someone: settle their oldest entries and
        // keep any excess as advance credit (same as the Receive button on
        // the Lent / Borrowed screen) instead of demanding one entry.
        if (patch?.settlePerson) {
          const amountPaise = patch.amountPaise ?? entry.parsed.amountPaise ?? 0;
          if (amountPaise <= 0) return { ok: false, reason: 'Enter a valid amount.' };
          get().receiveForPerson(patch.settlePerson, 'lent', amountPaise, userId);
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? { ...e, status: 'applied', note: `Settled · ${patch.settlePerson}` }
                : e),
            otpQuestions: resolveOtpDraft(s.otpQuestions, id),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }

        // Money received back from someone: settle their lent entry instead
        // of touching a card.
        if (patch?.receivableId) {
          const rec = get().receivables.find((r) => r.id === patch.receivableId);
          if (!rec) return { ok: false, reason: 'That lent entry no longer exists.' };
          const amountPaise = patch.amountPaise ?? entry.parsed.amountPaise ?? 0;
          if (amountPaise <= 0) return { ok: false, reason: 'Enter a valid amount.' };
          get().markReceivablePayment(rec.id, amountPaise, userId);
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? {
                    ...e,
                    status: 'applied',
                    note: `Settled · ${rec.personName}`,
                    applied: {
                      receivableId: rec.id,
                      previousReceivablePaidAmount: rec.paidAmount,
                      previousReceivableStatus: rec.status,
                    },
                  }
                : e),
            otpQuestions: resolveOtpDraft(s.otpQuestions, id),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }

        const merged: ParsedCardSms = {
          ...entry.parsed,
          amountPaise: patch?.amountPaise ?? entry.parsed.amountPaise,
          merchant: patch?.merchant !== undefined ? patch.merchant : entry.parsed.merchant,
          kind: patch?.kind ?? entry.parsed.kind,
          eventDate: patch?.eventDate ?? entry.parsed.eventDate,
        };

        // The newest balance alert is the account's truth. An older message
        // confirmed later must not move the balance again (the balance alert
        // already includes its spend), and an older balance alert must not
        // overwrite a newer one.
        const newerBalanceFor = (accountId: string, at: number) =>
          get().smsInbox.some(
            (e) =>
              e.status === 'applied' &&
              e.parsed.kind === 'balance' &&
              e.applied?.accountId === accountId &&
              e.parsed.receivedAt > at,
          );

        // Balance alerts update a bank account; everything else a card.
        // A bank A/c message can never fall through to a credit card.
        const accountPlan = planAccountSmsApplication(
          merged, get().accounts, patch?.accountId, patch?.amountPaise,
        );
        // An explicitly chosen bank account (and no card) means the money
        // moved through the bank: never auto-match a card over it.
        const preferAccount = Boolean(patch?.accountId && !patch?.cardId && merged.kind !== 'balance');
        const plan = accountPlan || preferAccount
          ? null
          : planSmsApplication(merged, get().cards, get().transactions, patch?.cardId);

        if (!plan && !accountPlan) {
          // A spend/credit with an explicitly chosen bank account is applied
          // below by moving that account - it must not be parked as
          // "needs details" first (that early return made the bank path
          // unreachable: a UPI debit from a bank could never be applied).
          const canBankSpend = Boolean(
            patch?.accountId &&
            merged.amountPaise != null &&
            (merged.kind === 'spend' || merged.kind === 'payment' ||
              merged.kind === 'credit' || merged.kind === 'refund'),
          );
          if (!canBankSpend) {
            // The same spend is already in the ledger (a previous copy, or
            // the user logged it by hand): record the decision instead of
            // leaving the row pending forever.
            const targetCard = patch?.cardId
              ? get().cards.find((c) => c.id === patch.cardId)
              : findCardForSms(get().cards, merged);
            if (targetCard && duplicateSmsSpend(merged, targetCard, get().transactions)) {
              set((s) => ({
                smsInbox: s.smsInbox.map((e) =>
                  e.id === id ? { ...e, status: 'ignored', note: 'Already tracked' } : e),
              }));
              get().rememberSmsIdentity(entry.parsed);
              enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
              return { ok: true, note: 'Already tracked as a transaction' };
            }
            set((s) => ({
              smsInbox: s.smsInbox.map((e) =>
                e.id === id ? { ...e, status: 'needs_review' } : e),
            }));
            enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
            return {
              ok: false,
              reason: 'Pick the card, bank account or wallet this was paid from.',
            };
          }
        }

        if (accountPlan) {
          // A newer balance alert was already applied: this older one would
          // roll the account back in time.
          if (newerBalanceFor(accountPlan.account.id, entry.parsed.receivedAt)) {
            set((s) => ({
              smsInbox: s.smsInbox.map((e) =>
                e.id === id ? { ...e, status: 'ignored', note: 'Newer balance applied' } : e),
            }));
            enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
            return { ok: true, note: 'A newer balance was already applied' };
          }
          const previousAccountAmount = accountPlan.account.amount;
          get().editAccountBalance(accountPlan.account.id, accountPlan.balancePaise, userId);
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? {
                    ...e,
                    status: 'applied',
                    applied: { accountId: accountPlan.account.id, previousAccountAmount },
                  }
                : e),
            otpQuestions: resolveOtpDraft(s.otpQuestions, id),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }

        // A spend/credit handled by a bank account (UPI from the bank): move
        // the balance and log the transaction even when no card matches.
        if (
          !plan &&
          patch?.accountId &&
          merged.amountPaise != null &&
          (merged.kind === 'spend' || merged.kind === 'payment' ||
            merged.kind === 'credit' || merged.kind === 'refund')
        ) {
          const acc = get().accounts.find((a) => a.id === patch.accountId);
          if (!acc) return { ok: false, reason: 'That bank account no longer exists.' };
          const isCredit = merged.kind === 'credit' || merged.kind === 'refund';
          const amount = merged.amountPaise;
          const previousAccountAmount = acc.amount;
          // A newer balance alert already includes this movement: keep the
          // transaction, but do not move the account balance again.
          if (!newerBalanceFor(acc.id, entry.parsed.receivedAt)) {
            get().editAccountBalance(
              acc.id,
              isCredit ? acc.amount + amount : Math.max(0, acc.amount - amount),
              userId,
            );
          }
          const transactionId = get().addTransaction(
            {
              type: isCredit ? 'income' : 'expense',
              amount,
              currency: 'INR',
              date: new Date(entry.parsed.receivedAt).toISOString(),
              category:
                patch?.category?.trim() ||
                (learnedCategory(merged.merchant ?? '', get().transactions, isCredit ? 'income' : 'expense') ??
                  autoDetectCategory(merged.merchant ?? merged.redactedBody, isCredit ? 'income' : 'expense')),
              notes: `${merged.merchant ?? 'Bank transaction'}${merged.refId ? ` — Ref ${merged.refId}` : ' — SMS'}`,
              source: 'manual',
              paymentMode: 'upi',
            },
            userId,
          );
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id
                ? {
                    ...e,
                    status: 'applied',
                    applied: { accountId: acc.id, previousAccountAmount, transactionId },
                  }
                : e),
            otpQuestions: resolveOtpDraft(s.otpQuestions, id),
          }));
          get().rememberSmsIdentity(entry.parsed);
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return { ok: true };
        }
        if (!plan) {
          set((s) => ({
            smsInbox: s.smsInbox.map((e) =>
              e.id === id ? { ...e, status: 'needs_review' } : e),
          }));
          enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
          return {
            ok: false,
            reason: 'Could not match this message to a card or account.',
          };
        }

        const previousCard = cardSnapshot(plan.card);
        let transactionId: string | undefined;
        // The category confirmed in the review sheet wins over the detector.
        const planned = plan.transaction
          ? {
              ...plan.transaction,
              category: patch?.category?.trim() || plan.transaction.category,
            }
          : undefined;
        if (planned && !patch?.skipExpense) transactionId = get().addTransaction(planned, userId);
        get().editCard(plan.card.id, plan.next, userId);
        // A card payment that left a bank account moves money there too: the
        // same payment must not stay in both ledgers.
        let paidFrom: { accountId: string; previousAccountAmount: number } | null = null;
        if (patch?.payFromAccountId) {
          const acc = get().accounts.find((a) => a.id === patch.payFromAccountId);
          if (acc) {
            paidFrom = { accountId: acc.id, previousAccountAmount: acc.amount };
            if (!newerBalanceFor(acc.id, entry.parsed.receivedAt)) {
              get().editAccountBalance(acc.id, Math.max(0, acc.amount - plan.amountPaise), userId);
            }
          }
        }
        set((s) => ({
          smsInbox: s.smsInbox.map((e) =>
            e.id === id
              ? {
                  ...e,
                  status: 'applied',
                  applied: {
                    cardId: plan.card.id,
                    transactionId,
                    previousCard,
                    ...(paidFrom ?? {}),
                  },
                }
              : e),
          // Saving (or ignoring) an OTP follow-up draft closes its question.
          otpQuestions: resolveOtpDraft(s.otpQuestions, id),
        }));
        get().rememberSmsIdentity(entry.parsed);
        enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
        return { ok: true };
      },

      applySmsSplit: (id, opts, userId) => {
        const entry = get().smsInbox.find((e) => e.id === id);
        if (!entry || entry.status === 'applied' || entry.status === 'ignored') {
          return { ok: false, reason: 'This message was already reviewed.' };
        }

        const total = Math.max(0, Math.round(opts.amountPaise));
        if (total <= 0) return { ok: false, reason: 'Enter a valid amount.' };

        // Who owes what: one row per person, empty rows dropped.
        const shares = opts.shares
          .map((s) => ({
            person: s.person.trim(),
            amountPaise: Math.max(0, Math.round(s.amountPaise)),
            receivableId: s.receivableId,
            cashbackPaise: Math.max(0, Math.round(s.cashbackPaise ?? 0)),
            type: s.type,
          }))
          .filter((s) => s.person && s.amountPaise > 0);
        if (shares.length === 0) return { ok: false, reason: 'Split it with at least one person.' };
        const owed = shares.reduce((sum, s) => sum + s.amountPaise, 0);
        if (owed > total) return { ok: false, reason: 'The shares add up to more than the amount.' };
        const myShare = total - owed;
        const title = opts.title.trim() || entry.parsed.merchant || 'Shared expense';

        // The full amount left ONE source (card, bank account or wallet); the
        // split only changes who ends up paying which part.
        const card =
          opts.cardId || !opts.accountId && !opts.walletId
            ? (opts.cardId ? get().cards.find((c) => c.id === opts.cardId) : undefined) ??
              findCardForSms(get().cards, entry.parsed)
            : undefined;
        const wallet = opts.walletId
          ? get().wallets.find((w) => w.id === opts.walletId)
          : undefined;
        const account =
          !wallet && opts.accountId
            ? get().accounts.find((a) => a.id === opts.accountId)
            : undefined;
        if (!card && !wallet && !account) {
          return { ok: false, reason: 'Pick the card, bank account or wallet this was paid from.' };
        }

        let previousCard: SmsAppliedCardState | undefined;
        let previousWalletAmount: number | undefined;
        let previousAccountAmount: number | undefined;
        let accountMovedId: string | undefined;

        if (wallet) {
          previousWalletAmount = wallet.amount;
          get().setWalletAmount(wallet.id, Math.max(0, wallet.amount - total), userId);
        } else if (account) {
          // A newer balance alert already includes this movement: keep the
          // account as it is instead of rolling it back.
          const coveredByBalance = get().smsInbox.some(
            (e) =>
              e.status === 'applied' &&
              e.parsed.kind === 'balance' &&
              e.applied?.accountId === account.id &&
              e.parsed.receivedAt > entry.parsed.receivedAt,
          );
          if (!coveredByBalance) {
            previousAccountAmount = account.amount;
            accountMovedId = account.id;
            get().editAccountBalance(account.id, Math.max(0, account.amount - total), userId);
          }
        } else if (card) {
          previousCard = cardSnapshot(card);
          get().editCard(
            card.id,
            {
              balance: card.balance + total,
              currentOutstanding: (card.currentOutstanding ?? card.balance) + total,
            },
            userId,
          );
        }

        // Only MY share is an expense (and so only it needs a category).
        const transactionId =
          myShare > 0
            ? get().addTransaction(
                {
                  type: 'expense',
                  amount: myShare,
                  currency: 'INR',
                  date: new Date(entry.parsed.receivedAt).toISOString(),
                  category:
                    opts.category?.trim() ||
                    learnedCategory(title, get().transactions) ||
                    autoDetectCategory(title, 'expense'),
                  notes: title,
                  source: 'manual',
                  paymentMode: card ? 'card' : wallet ? `wallet:${wallet.name}` : 'upi',
                  linkedCardId: card?.id,
                },
                userId,
              )
            : undefined;

        // The rest is money owed one way or the other: a lent / borrowed entry
        // per person, never an expense. A share can top up an existing entry
        // (with its cashback) instead of creating a row.
        const createdReceivableIds: string[] = [];
        const previousReceivables: Array<{ id: string; amount: number; cashback?: number; paidAmount: number }> = [];
        for (const share of shares) {
          const target = share.receivableId
            ? get().receivables.find((r) => r.id === share.receivableId)
            : undefined;
          if (target) {
            previousReceivables.push({
              id: target.id,
              amount: target.amount,
              cashback: target.cashback,
              paidAmount: target.paidAmount,
            });
            get().editReceivable(
              target.id,
              {
                amount: target.amount + share.amountPaise,
                cashback: (target.cashback || 0) + (share.cashbackPaise || 0),
              },
              userId,
            );
            continue;
          }
          createdReceivableIds.push(
            get().addReceivable(
              {
                personName: share.person,
                amount: share.amountPaise,
                paidAmount: 0,
                dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
                note: title,
                type: share.type ?? 'lent',
                status: 'pending',
                cashback: share.cashbackPaise ?? 0,
              },
              userId,
            ).id,
          );
        }

        const owedLabel = `₹${(owed / 100).toLocaleString('en-IN')}`;
        set((s) => ({
          smsInbox: s.smsInbox.map((e) =>
            e.id === id
              ? {
                  ...e,
                  status: 'applied',
                  note: `${shares.length === 1 ? shares[0].person : `${shares.length} people`} · ${owedLabel}`,
                  applied: {
                    cardId: card?.id,
                    accountId: accountMovedId,
                    walletId: wallet?.id,
                    transactionId,
                    previousCard,
                    previousAccountAmount,
                    previousWalletAmount,
                    createdReceivableIds,
                    previousReceivables: previousReceivables.length ? previousReceivables : undefined,
                  },
                }
              : e),
          otpQuestions: resolveOtpDraft(s.otpQuestions, id),
        }));
        get().rememberSmsIdentity(entry.parsed);
        enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
        return { ok: true };
      },

      applyMilkDelivery: (id, userId) => {
        const entry = get().smsInbox.find((e) => e.id === id);
        if (!entry || entry.status === 'applied' || entry.status === 'ignored') return;
        const amount = entry.parsed.amountPaise ?? 0;
        if (amount <= 0) return;

        // The real payment alert (PhonePe, bank or card) is the source of
        // truth when it arrived around the same time: apply it and link the
        // milk row instead of counting the same money twice. Already-applied
        // alerts count too (the payment may have landed in an earlier batch).
        const payment = get().smsInbox.find(
          (e) =>
            e.id !== id &&
            e.status !== 'ignored' &&
            e.parsed.kind !== 'otp' &&
            !isSidsFarmDelivery(e.parsed.sender, e.parsed.redactedBody) &&
            e.parsed.amountPaise === amount &&
            Math.abs(e.parsed.receivedAt - entry.parsed.receivedAt) <= 20 * 60_000,
        );
        if (payment) {
          if (payment.status !== 'applied') get().applySmsEntry(payment.id, undefined, userId);
          const appliedPayment = get().smsInbox.find((e) => e.id === payment.id);
          if (appliedPayment?.status === 'applied') {
            // The payment is the money movement; label its transaction as
            // milk so the spend reads correctly everywhere.
            const linkedTx = appliedPayment.applied?.transactionId;
            if (linkedTx) {
              const category = learnedCategory('milk', get().transactions) ?? 'Grocery';
              get().editTransaction(linkedTx, { category, notes: `Milk · ${SIDS_FARM_MERCHANT}` }, userId);
            }
            set((s) => ({
              smsInbox: s.smsInbox.map((e) =>
                e.id === id
                  ? {
                      ...e,
                      status: 'applied',
                      note: `Linked · ${appliedPayment.parsed.issuer ?? appliedPayment.parsed.merchant ?? 'payment'}`,
                    }
                  : e),
            }));
            get().rememberSmsIdentity(entry.parsed);
            enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
            return;
          }
        }

        // No payment alert arrived: log the milk expense and take it from the
        // Sid's Farm wallet when the user keeps one, else the PhonePe balance
        // (the usual source), keeping the old balance so the undo is exact.
        const category = learnedCategory('milk', get().transactions) ?? 'Grocery';
        // The delivery date in the message is the spend date; the receipt
        // time is only the fallback.
        const deliveryDate = milkDeliveryDate(entry.parsed.redactedBody);
        const transactionId = get().addTransaction(
          {
            type: 'expense',
            amount,
            currency: 'INR',
            date: deliveryDate
              ? new Date(`${deliveryDate}T12:00:00`).toISOString()
              : new Date(entry.parsed.receivedAt).toISOString(),
            category,
            notes: `Milk · ${SIDS_FARM_MERCHANT}`,
            source: 'manual',
            paymentMode: 'upi',
          },
          userId,
        );
        const wallet =
          get().wallets.find((w) => /sid'?s\s*farm/i.test(w.name)) ??
          get().wallets.find((w) => w.id === 'phonepe');
        if (wallet) get().setWalletAmount(wallet.id, wallet.amount - amount, userId);
        set((s) => ({
          smsInbox: s.smsInbox.map((e) =>
            e.id === id
              ? {
                  ...e,
                  status: 'applied',
                  applied: {
                    transactionId,
                    walletId: wallet?.id,
                    previousWalletAmount: wallet?.amount,
                  },
                }
              : e),
        }));
        get().rememberSmsIdentity(entry.parsed);
        enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
      },

      markFuelSmsLogged: (id, fuelFillId) => {
        set((s) => ({
          smsInbox: s.smsInbox.map((e) =>
            e.id === id
              ? { ...e, status: 'applied', note: 'Logged as fuel fill', applied: { fuelFillId } }
              : e,
          ),
        }));
        const entry = get().smsInbox.find((e) => e.id === id);
        if (entry) get().rememberSmsIdentity(entry.parsed);
        enqueueSmsCloudRow(entry);
      },

      ignoreSmsEntry: (id) => {
        set((s) => ({
          smsInbox: s.smsInbox.map((e) => (e.id === id ? { ...e, status: 'ignored' } : e)),
          otpQuestions: resolveOtpDraft(s.otpQuestions, id),
        }));
        const entry = get().smsInbox.find((e) => e.id === id);
        if (entry) get().rememberSmsIdentity(entry.parsed);
        enqueueSmsCloudRow(entry);
      },

      reopenSmsEntry: (id, userId) => {
        const entry = get().smsInbox.find((e) => e.id === id);
        if (!entry) return;
        // The decision is being reconsidered: drop the ledger mark too,
        // otherwise applying it later would be blocked as "already applied".
        const identity = smsIdentity(entry.parsed);
        set((s) => ({
          smsAppliedLedger: s.smsAppliedLedger.filter((i) => i !== identity),
          smsInbox: s.smsInbox.map((e) =>
            e.id === id ? { ...e, status: 'needs_review', note: undefined } : e,
          ),
        }));
        enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
      },

      undoSmsEntry: (id, userId) => {
        const entry = get().smsInbox.find((e) => e.id === id);
        if (!entry?.applied) return;
        if (entry.applied.transactionId) {
          get().deleteTransaction(entry.applied.transactionId, userId);
        }
        if (entry.applied.cardId && entry.applied.previousCard) {
          get().editCard(entry.applied.cardId, entry.applied.previousCard, userId);
        }
        if (entry.applied.accountId && entry.applied.previousAccountAmount != null) {
          get().editAccountBalance(entry.applied.accountId, entry.applied.previousAccountAmount, userId);
        }
        if (entry.applied.receivableId && entry.applied.previousReceivablePaidAmount != null) {
          get().editReceivable(
            entry.applied.receivableId,
            {
              paidAmount: entry.applied.previousReceivablePaidAmount,
              status: entry.applied.previousReceivableStatus,
            },
            userId,
          );
        }
        if (entry.applied.createdReceivableId) {
          // The lent entry was created BY this message: undo removes it.
          get().deleteReceivable(entry.applied.createdReceivableId, userId);
        }
        if (entry.applied.createdReceivableIds) {
          // A multi-person split created one lent entry per person.
          for (const receivableId of entry.applied.createdReceivableIds) {
            get().deleteReceivable(receivableId, userId);
          }
        }
        for (const prev of entry.applied.previousReceivables ?? []) {
          // Only restore an entry that still exists.
          if (get().receivables.some((r) => r.id === prev.id)) {
            get().editReceivable(
              prev.id,
              { amount: prev.amount, cashback: prev.cashback, paidAmount: prev.paidAmount },
              userId,
            );
          }
        }
        if (entry.applied.walletId && entry.applied.previousWalletAmount != null) {
          get().setWalletAmount(entry.applied.walletId, entry.applied.previousWalletAmount, userId);
        }
        set((s) => ({
          smsInbox: s.smsInbox.map((e) =>
            e.id === id ? { ...e, status: 'ignored', applied: undefined, note: 'Undone' } : e),
        }));
        enqueueSmsCloudRow(get().smsInbox.find((e) => e.id === id), userId);
      },

      answerOtpQuestion: (id, answer) => {
        const question = get().otpQuestions.find((q) => q.id === id);
        if (!question) return;
        set((s) => ({
          otpQuestions: s.otpQuestions.map((q) =>
            q.id === id
              ? {
                  ...q,
                  answer,
                  answeredAt: Date.now(),
                  status: answer === 'yes' ? 'answered' : 'resolved',
                }
              : q),
        }));
        if (answer !== 'yes') return;
        // "It went through" but no transaction alert was captured: open a
        // review row so the amount/merchant can be filled in.
        const draftId = `otp_${id}`;
        if (get().smsInbox.some((e) => e.id === draftId)) return;
        const parsed: ParsedCardSms = {
          id: draftId, source: 'sms', sender: 'OTP', receivedAt: question.at,
          issuer: question.issuer, bankKey: question.bankKey, cardLast4: question.cardLast4,
          accountLast4: null,
          kind: 'spend', amountPaise: null, merchant: null,
          eventDate: new Date(question.at).toISOString().slice(0, 10),
          refId: null,
          availableLimitPaise: null, availableBalancePaise: null,
          billAmountPaise: null, minimumDuePaise: null, dueDate: null,
          isOtp: false, confidence: 'low', redactedBody: 'OTP confirmed by you',
        };
        set((s) => ({
          smsInbox: [...s.smsInbox, {
            id: draftId,
            fingerprint: `otp:${id}`,
            parsed,
            status: 'needs_review',
            createdAt: new Date().toISOString(),
            note: 'Enter the amount from the OTP payment',
          }],
        }));
      },
    }),
    {
      // v17 — SMS auto-capture inbox. Existing installs are carried forward
      // from v16 (or older) with the new lists defaulted; no local data lost.
      name: 'meridian-finance-storage-v17',
      storage: financeStorage,
      version: 17,
      migrate: migrateFinancePersisted,
    }
  )
);

const FIXED_EXPENSES_FIX_FLAG = 'meridian-fixed-expense-fixes-v2';

/**
 * One-time data fixes + default additions for fixed expenses:
 * - "Flat Rent" amount -> ₹10,400 (10.4k)
 * - All SIPs (Investments category) -> due on the 1st of the month
 * - Add "Electricity Bill" (variable amount, default ₹500) if missing
 * - Order: Rent, Electricity, Flexi Cap SIP, Midcap SIP, Small Cap SIP, rest
 * Changes stay local; the existing login sync (seedSupabase) pushes them to
 * the cloud via upsert. Guarded by an AsyncStorage flag so it runs once.
 */
export async function seedFixedExpenseFixes(): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(FIXED_EXPENSES_FIX_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    let changed = false;

    let fixedExpenses = state.fixedExpenses.map((f) => {
      let updated = f;
      const name = (f.name || '').toLowerCase();
      if (name.includes('rent') && f.amount !== 1040000) {
        updated = { ...updated, amount: 1040000 };
        changed = true;
      }
      if (f.category === 'Investments' && f.billingDay !== 1) {
        updated = { ...updated, billingDay: 1 };
        changed = true;
      }
      return updated;
    });

    let hasElectricity = fixedExpenses.some((f) => (f.name || '').toLowerCase().includes('electricity'));
    if (!hasElectricity) {
      const now = new Date();
      const due = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const newFix: FixedExpense = {
        id: `fx_elec_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Electricity Bill',
        amount: 50000,
        billingDay: 1,
        category: 'Utilities',
        lastPaidMonth: '',
        dueDate: due.toISOString(),
      };
      fixedExpenses = [newFix, ...fixedExpenses];
      hasElectricity = true;
      changed = true;
    }

    const ORDER = ['rent', 'electricity', 'flexi', 'invesco', 'motilal', 'midcap', 'mid cap', 'small cap'];
    const ranked = new Map<string, number>();
    fixedExpenses.forEach((f) => {
      const name = (f.name || '').toLowerCase();
      const idx = ORDER.findIndex((k) => name.includes(k));
      ranked.set(f.id, idx === -1 ? ORDER.length : idx);
    });
    const sorted = [...fixedExpenses].sort((a, b) => (ranked.get(a.id) ?? ORDER.length) - (ranked.get(b.id) ?? ORDER.length));
    if (JSON.stringify(sorted.map((s) => s.id)) !== JSON.stringify(fixedExpenses.map((s) => s.id))) {
      fixedExpenses = sorted;
      changed = true;
    }

    if (changed) {
      useFinanceStore.setState({ fixedExpenses });
      console.warn('[FinanceStore] Applied fixed expense fixes (rent 10.4k, SIPs due 1st, Electricity Bill, ordered)');
    }
    await AsyncStorage.setItem(FIXED_EXPENSES_FIX_FLAG, 'done');
  } catch (e) {
    console.warn('[FinanceStore] seedFixedExpenseFixes failed:', e);
  }
}

const FIXED_EXPENSES_FIX_V3_FLAG = 'meridian-fixed-expense-fixes-v3';

/**
 * Next occurrence of a day-of-month strictly after today. For last-day
 * expenses (day 31 convention) the target is the actual last day of the
 * month, so Feb gets the 28th/29th and 30-day months get the 30th.
 */
function nextDayOfMonth(day: number, isLastDay = false): Date {
  const now = new Date();
  const lastDayThis = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const targetDay = isLastDay ? lastDayThis : Math.min(day, lastDayThis);
  let d = new Date(now.getFullYear(), now.getMonth(), targetDay);
  d.setHours(0, 0, 0, 0);
  if (d <= now) {
    const lastDayNext = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
    d = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      isLastDay ? lastDayNext : Math.min(day, lastDayNext)
    );
    d.setHours(0, 0, 0, 0);
  }
  return d;
}

/**
 * One-time data fix (v3): fixed monthly obligations must be due on the 1st
 * (rent, electricity, Parag Parikh Flexi Cap, HDFC Midcap, Nippon Small Cap)
 * and adds the ₹120 "Emergency Fund SIP" (Kite/Zerodha) due on the last day
 * of each month. Runs AFTER the cloud pull so it edits real cloud data, and
 * enqueues each change so it syncs back to the cloud (no local-only edits).
 * Guarded by its own AsyncStorage flag.
 */
export async function seedFixedExpenseFixesV3(userId?: string): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(FIXED_EXPENSES_FIX_V3_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    const fixedExpenses = [...state.fixedExpenses];
    const changes: Array<{ id: string; action: 'create' | 'update'; data: Record<string, unknown> }> = [];

    const FIRST_OF_MONTH_KEYS = ['rent', 'electricity', 'parag', 'flexi', 'midcap', 'mid cap', 'nippon', 'small cap'];

    for (const f of fixedExpenses) {
      const name = (f.name || '').toLowerCase();
      const isFirst = FIRST_OF_MONTH_KEYS.some((k) => name.includes(k));
      // Local patch uses camelCase fields; the cloud payload is built from
      // the merged local row via fixedExpenseRow (full row, snake_case).
      const localPatch: Partial<FixedExpense> = {};
      if (isFirst && f.billingDay !== 1) {
        localPatch.billingDay = 1;
      }
      if (isFirst) {
        const due = nextDayOfMonth(1);
        if (new Date(f.dueDate).getTime() !== due.getTime()) {
          localPatch.dueDate = due.toISOString();
        }
      }
      if (name.includes('rent') && f.amount !== 1040000) {
        localPatch.amount = 1040000;
      }
      if (Object.keys(localPatch).length > 0) {
        const idx = fixedExpenses.findIndex((x) => x.id === f.id);
        if (idx !== -1) {
          fixedExpenses[idx] = { ...fixedExpenses[idx], ...localPatch };
          changes.push({ id: f.id, action: 'update', data: fixedExpenseRow(fixedExpenses[idx], userId) });
        }
      }
    }

    // Emergency Fund SIP — ₹120 into Kite (Zerodha) on the last day of each month
    const hasEmergency = fixedExpenses.some((f) => (f.name || '').toLowerCase().includes('emergency'));
    if (!hasEmergency) {
      const due = nextDayOfMonth(31, true);
      const newFix: FixedExpense = {
        id: `fx_emergency_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Emergency Fund SIP',
        amount: 12000,
        billingDay: 31,
        category: 'Investments',
        lastPaidMonth: '',
        dueDate: due.toISOString(),
      };
      fixedExpenses.push(newFix);
      changes.push({
        id: newFix.id,
        action: 'create',
        data: {
          id: newFix.id,
          name: newFix.name,
          amount: newFix.amount,
          billing_day: newFix.billingDay,
          category: newFix.category,
          last_paid_month: newFix.lastPaidMonth,
          due_date: newFix.dueDate,
        },
      });
    }

    if (changes.length > 0) {
      useFinanceStore.setState({ fixedExpenses });
      console.warn('[FinanceStore] Applied fixed expense fixes v3 (due 1st / last-day, Emergency Fund SIP ₹120)');
      for (const c of changes) {
        enqFlush('fixed_expenses', c.action, { ...c.data, user_id: userId || null });
      }
    }
    await AsyncStorage.setItem(FIXED_EXPENSES_FIX_V3_FLAG, 'done');
  } catch (e) {
    console.warn('[FinanceStore] seedFixedExpenseFixesV3 failed:', e);
  }
}

const FIXED_EXPENSES_FIX_V4_FLAG = 'meridian-fixed-expense-fixes-v4';
const FIXED_EXPENSE_SCHEDULE_V4_FLAG = 'meridian-fixed-expense-schedule-v4';

/** IST date key (YYYY-MM-DD) — safe from any runtime timezone. */
export function istDateKey(d: Date = new Date()): string {
  return new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
}

/**
 * Amount changes scheduled for 2027-01-01 (seeded as pending, applied on
 * the first boot on/after that date). Amounts are integers in paise.
 */
const SCHEDULE_V4_EFFECTIVE = '2027-01-01';
const SCHEDULE_V4_AMOUNTS: Array<{ matchKeys: string[]; amount: number }> = [
  { matchKeys: ['mid cap', 'midcap'], amount: 50000 },   // HDFC Mid Cap → ₹500
  { matchKeys: ['small cap'], amount: 50000 },           // HDFC Small Cap → ₹500
  { matchKeys: ['motilal'], amount: 100000 },            // Motilal Oswal Green ₹500 → ₹1,000
  { matchKeys: ['electricity'], amount: 26400 },         // Electricity Bill default → ₹264 (still editable monthly)
];

/**
 * One-time data fix (v4): removes the Emergency Fund SIP, adds the
 * Invesco Flexi Cap SIP (₹1,000, initially parked) and the Motilal
 * Oswal Green row (₹500 today), and arms the scheduled 2027-01-01 amount
 * changes (HDFC Mid/Small Cap → ₹500, Motilal → ₹1,000). Runs AFTER the
 * cloud pull; edits sync back through the central queue. The Invesco row is
 * subsequently activated by activateInvescoFlexiCapSIP().
 * Guarded by its own AsyncStorage flag.
 */
export async function seedFixedExpenseFixesV4(userId?: string): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(FIXED_EXPENSES_FIX_V4_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    let fixedExpenses = [...state.fixedExpenses];
    const changes: Array<{ action: 'create' | 'update' | 'delete'; data: Record<string, unknown> }> = [];

    const rowFor = (keys: string[]) =>
      fixedExpenses.find((f) => keys.some((k) => (f.name || '').toLowerCase().includes(k)));

    // 1) Emergency Fund SIP — retired.
    const emergency = rowFor(['emergency']);
    if (emergency) {
      fixedExpenses = fixedExpenses.filter((f) => f.id !== emergency.id);
      changes.push({ action: 'delete', data: { id: emergency.id, user_id: userId || null } });
    }

    // 2) Invesco Flexi Cap SIP ₹1,000 — seeded parked here; it is activated
    //    as a live monthly obligation by activateInvescoFlexiCapSIP().
    if (!rowFor(['invesco'])) {
      const invesco: FixedExpense = {
        id: `fx_invesco_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Invesco Flexi Cap SIP',
        amount: 100000,
        billingDay: 1,
        category: 'Investments',
        lastPaidMonth: '2026-12',
        dueDate: new Date(2027, 0, 1).toISOString(),
      };
      fixedExpenses.push(invesco);
      changes.push({
        action: 'create',
        data: {
          id: invesco.id, name: invesco.name, amount: invesco.amount,
          billing_day: invesco.billingDay, category: invesco.category,
          last_paid_month: invesco.lastPaidMonth, due_date: invesco.dueDate,
          user_id: userId || null,
        },
      });
    }

    // 3) Motilal Oswal Green — currently ₹500/month due the 1st. Create if
    //    missing; the ₹1,000 change is scheduled (see SCHEDULE_V4_AMOUNTS).
    if (!rowFor(['motilal'])) {
      const motilal: FixedExpense = {
        id: `fx_motilal_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Motilal Oswal Green',
        amount: 50000,
        billingDay: 1,
        category: 'Investments',
        lastPaidMonth: '',
        dueDate: nextDayOfMonth(1).toISOString(),
      };
      fixedExpenses.push(motilal);
      changes.push({
        action: 'create',
        data: {
          id: motilal.id, name: motilal.name, amount: motilal.amount,
          billing_day: motilal.billingDay, category: motilal.category,
          last_paid_month: motilal.lastPaidMonth, due_date: motilal.dueDate,
          user_id: userId || null,
        },
      });
    }

    if (changes.length > 0) {
      useFinanceStore.setState({ fixedExpenses });
      for (const c of changes) {
        enqFlush('fixed_expenses', c.action, c.data);
      }
    }

    // Arm the 2027 scheduled amount changes.
    const scheduleFlag = await AsyncStorage.getItem(FIXED_EXPENSE_SCHEDULE_V4_FLAG);
    if (!scheduleFlag) {
      await AsyncStorage.setItem(FIXED_EXPENSE_SCHEDULE_V4_FLAG, 'pending');
    }

    await AsyncStorage.setItem(FIXED_EXPENSES_FIX_V4_FLAG, 'done');
    console.warn('[FinanceStore] Applied fixed expense fixes v4 (no Emergency SIP, +Invesco/Motilal, 2027 schedule armed)');
  } catch (e) {
    console.warn('[FinanceStore] seedFixedExpenseFixesV4 failed:', e);
  }
}

const INVESCO_SIP_FLAG = 'meridian-invesco-flexicap-sip-v1';

/**
 * One-time activation of the Invesco Flexi Cap SIP as a LIVE monthly
 * obligation (₹1,000 due on the 1st of every month). An earlier build seeded
 * this row but parked it as paid until 2027-01 so its reminder stayed silent;
 * this turns it on from the current month and removes any duplicate copies.
 * Runs AFTER the cloud pull so the edit applies to real cloud data, and
 * enqueues every change back to Supabase. Guarded by its own AsyncStorage flag.
 */
export async function activateInvescoFlexiCapSIP(userId?: string): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(INVESCO_SIP_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    const invescoRows = state.fixedExpenses.filter((f) =>
      (f.name || '').toLowerCase().includes('invesco')
    );
    const keep = invescoRows[0];
    const due = nextDayOfMonth(1).toISOString();
    const currentMonth = istDateKey().slice(0, 7);
    // The parked seed row is marked paid for the current month too, so the
    // paid field alone can't tell it apart from a real payment. A "… — Paid"
    // fixed-expense transaction this month is the proof: never un-pay then.
    const paidThisMonth = !!keep && !!keep.lastPaidMonth && keep.lastPaidMonth >= currentMonth &&
      state.transactions.some((t) =>
        t.type === 'fixed_expense' &&
        istDateKey(new Date(t.date)).slice(0, 7) === currentMonth &&
        (t.notes ?? '').startsWith(keep.name)
      );
    const changes: Array<{
      action: 'create' | 'update' | 'delete';
      data: Record<string, unknown>;
    }> = [];

    const sip = {
      name: 'Invesco Flexi Cap SIP',
      amount: 100000, // ₹1,000
      billingDay: 1,
      category: 'Investments',
      lastPaidMonth: paidThisMonth ? keep!.lastPaidMonth : '', // active: unpaid for the current month
      dueDate: paidThisMonth ? keep!.dueDate : due,
    };

    if (keep) {
      // Keep the existing id so cloud rows are updated, not duplicated.
      const idx = state.fixedExpenses.findIndex((f) => f.id === keep.id);
      if (idx !== -1) {
        const updated = [...state.fixedExpenses];
        updated[idx] = { ...updated[idx], ...sip };
        useFinanceStore.setState({ fixedExpenses: updated });
      }
      changes.push({
        action: 'update',
        data: {
          id: keep.id, name: sip.name, amount: sip.amount,
          billing_day: sip.billingDay, category: sip.category,
          last_paid_month: sip.lastPaidMonth, due_date: sip.dueDate,
          user_id: userId || null,
        },
      });
      // Drop any extra copies so the SIP is listed exactly once.
      for (const dup of invescoRows.slice(1)) {
        useFinanceStore.setState((s) => ({
          fixedExpenses: s.fixedExpenses.filter((f) => f.id !== dup.id),
        }));
        changes.push({ action: 'delete', data: { id: dup.id, user_id: userId || null } });
      }
    } else {
      const created: FixedExpense = {
        id: `fx_invesco_${Math.random().toString(36).substring(2, 8)}`,
        ...sip,
      };
      useFinanceStore.setState((s) => ({ fixedExpenses: [...s.fixedExpenses, created] }));
      changes.push({
        action: 'create',
        data: {
          id: created.id, name: created.name, amount: created.amount,
          billing_day: created.billingDay, category: created.category,
          last_paid_month: created.lastPaidMonth, due_date: created.dueDate,
          user_id: userId || null,
        },
      });
    }

    for (const c of changes) enqFlush('fixed_expenses', c.action, c.data);

    await AsyncStorage.setItem(INVESCO_SIP_FLAG, 'done');
    console.warn('[FinanceStore] Activated Invesco Flexi Cap SIP (₹1,000, due 1st monthly)');
  } catch (e) {
    console.warn('[FinanceStore] activateInvescoFlexiCapSIP failed:', e);
  }
}

const INVESCO_PAID_REPAIR_FLAG = 'meridian-invesco-paid-repair-v1';

/**
 * One-time repair for the build that activated the Invesco SIP: that
 * activation cleared an already-paid month. If the row is unpaid now but a
 * matching "… — Paid" fixed-expense transaction exists this month, restore the
 * paid month and upsert the FULL row (which also unwedges a partial update that
 * has been retrying forever). Runs once, then user actions always win.
 */
export async function repairInvescoPaidState(userId?: string): Promise<void> {
  try {
    if ((await AsyncStorage.getItem(INVESCO_PAID_REPAIR_FLAG)) === 'done') return;
    const state = useFinanceStore.getState();
    const month = istDateKey().slice(0, 7);
    const invesco = state.fixedExpenses.find((f) =>
      (f.name || '').toLowerCase().includes('invesco')
    );
    if (invesco && !(invesco.lastPaidMonth && invesco.lastPaidMonth >= month)) {
      const paid = state.transactions.some((t) =>
        t.type === 'fixed_expense' &&
        istDateKey(new Date(t.date)).slice(0, 7) === month &&
        (t.notes ?? '').startsWith(invesco.name)
      );
      if (paid) {
        const updated: FixedExpense = { ...invesco, lastPaidMonth: month };
        useFinanceStore.setState((s) => ({
          fixedExpenses: s.fixedExpenses.map((f) => (f.id === invesco.id ? updated : f)),
        }));
        enqFlush('fixed_expenses', 'create', fixedExpenseRow(updated, userId));
        console.warn('[FinanceStore] Restored the paid Invesco SIP month and re-queued the full row');
      }
    }
    await AsyncStorage.setItem(INVESCO_PAID_REPAIR_FLAG, 'done');
  } catch (e) {
    console.warn('[FinanceStore] repairInvescoPaidState failed:', e);
  }
}

/**
 * Collapses duplicate fixed-expense rows (same normalised name) left behind
 * by cross-device/cloud restores, where each device created its own id for
 * e.g. "Electricity Bill". Keeps the row that is paid for the current month
 * (falling back to the furthest due date), deletes the extras locally and via
 * the sync queue, and re-pushes the surviving row. Safe to run on every sync:
 * it does nothing when every name is unique.
 */
export async function dedupeFixedExpenses(userId?: string): Promise<void> {
  try {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const groups = new Map<string, FixedExpense[]>();
    for (const f of useFinanceStore.getState().fixedExpenses) {
      const key = (f.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!key) continue;
      const group = groups.get(key) ?? [];
      group.push(f);
      groups.set(key, group);
    }

    const changes: Array<{
      action: 'create' | 'update' | 'delete';
      data: Record<string, unknown>;
    }> = [];
    let survivors: FixedExpense[] | null = null;

    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const isPaid = (f: FixedExpense) => !!f.lastPaidMonth && f.lastPaidMonth >= currentMonth;
      const dueMs = (f: FixedExpense) => {
        const t = new Date(f.dueDate).getTime();
        return Number.isFinite(t) ? t : 0;
      };
      // Best row = paid this month, then furthest due date, then stable id.
      const best = [...group].sort((a, b) => {
        if (isPaid(a) !== isPaid(b)) return isPaid(a) ? -1 : 1;
        if (dueMs(a) !== dueMs(b)) return dueMs(b) - dueMs(a);
        return a.id.localeCompare(b.id);
      })[0];
      const dropIds = group.filter((f) => f.id !== best.id).map((f) => f.id);

      if (survivors === null) survivors = [...useFinanceStore.getState().fixedExpenses];
      survivors = survivors.filter((f) => !dropIds.includes(f.id));

      for (const id of dropIds) {
        changes.push({ action: 'delete', data: { id, user_id: userId || null } });
      }
      changes.push({
        action: 'update',
        data: {
          id: best.id, name: best.name, amount: best.amount,
          billing_day: best.billingDay, category: best.category,
          last_paid_month: best.lastPaidMonth, due_date: best.dueDate,
          user_id: userId || null,
        },
      });
    }

    if (survivors !== null && changes.length > 0) {
      useFinanceStore.setState({ fixedExpenses: survivors });
      for (const c of changes) enqFlush('fixed_expenses', c.action, c.data);
      console.warn(`[FinanceStore] Collapsed ${changes.length} duplicate fixed-expense rows`);
    }
  } catch (e) {
    console.warn('[FinanceStore] dedupeFixedExpenses failed:', e);
  }
}

/**
 * Applies the scheduled 2027-01-01 fixed-expense amount changes on the
 * first boot on/after the effective date. Cheap to call every boot: it
 * exits immediately once applied (flag) and before the effective date.
 */
export async function applyScheduledFixedExpenseChanges(userId?: string): Promise<void> {
  try {
    const scheduleFlag = await AsyncStorage.getItem(FIXED_EXPENSE_SCHEDULE_V4_FLAG);
    if (scheduleFlag !== 'pending') return;
    // Edelweiss parked-state repair (immediate + idempotent): rows seeded
    // before startsOn existed carry lastPaidMonth '2026-12', which rendered
    // as "Paid" all December. Convert the sentinel to a real startsOn so
    // the SIP reads as starting 2027-01-01 — it was never paid in December.
    {
      const edel0 = useFinanceStore.getState().fixedExpenses.find((f) => (f.name || '').toLowerCase().includes('edelweiss'));
      if (edel0 && edel0.lastPaidMonth === '2026-12' && !edel0.startsOn) {
        const repaired: FixedExpense = { ...edel0, lastPaidMonth: '', startsOn: '2027-01-01T00:00:00.000Z' };
        useFinanceStore.setState((s) => ({
          fixedExpenses: s.fixedExpenses.map((f) => (f.id === repaired.id ? repaired : f)),
        }));
        enqFlush('fixed_expenses', 'create', fixedExpenseRow(repaired, userId));
      }
    }
    if (istDateKey() < SCHEDULE_V4_EFFECTIVE) return;

    const state = useFinanceStore.getState();
    const fixedExpenses = [...state.fixedExpenses];
    const changes: Array<{ data: Record<string, unknown> }> = [];

    for (const { matchKeys, amount } of SCHEDULE_V4_AMOUNTS) {
      const row = fixedExpenses.find((f) => matchKeys.some((k) => (f.name || '').toLowerCase().includes(k)));
      if (!row || row.amount === amount) continue;
      const idx = fixedExpenses.findIndex((f) => f.id === row.id);
      fixedExpenses[idx] = { ...fixedExpenses[idx], amount };
      changes.push({ data: { id: row.id, amount, user_id: userId || null } });
    }

    // Defensive: the Invesco row must exist on/after the effective date.
    if (!fixedExpenses.some((f) => (f.name || '').toLowerCase().includes('invesco'))) {
      const invesco: FixedExpense = {
        id: `fx_invesco_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Invesco Flexi Cap SIP',
        amount: 100000,
        billingDay: 1,
        category: 'Investments',
        lastPaidMonth: '2026-12',
        dueDate: new Date(2027, 0, 1).toISOString(),
      };
      fixedExpenses.push(invesco);
      changes.push({
        data: {
          id: invesco.id, name: invesco.name, amount: invesco.amount,
          billing_day: invesco.billingDay, category: invesco.category,
          last_paid_month: invesco.lastPaidMonth, due_date: invesco.dueDate,
          user_id: userId || null,
        },
      });
    }

    // Edelweiss Recent IPO Fund SIP (₹1,000 from 2027-01-01): a startsOn
    // expense — live from its start date, no sentinel to clear. Rows seeded
    // before startsOn existed are migrated here (defensively; the repair
    // above usually got there first). A row already paid for Jan
    // (lastPaidMonth >= '2027-01') is never touched.
    const edelIdx = fixedExpenses.findIndex((f) => (f.name || '').toLowerCase().includes('edelweiss'));
    if (edelIdx !== -1) {
      const edel = fixedExpenses[edelIdx];
      const sentinel = edel.lastPaidMonth === '2026-12';
      if (!edel.startsOn || sentinel) {
        const inJan2027 = istDateKey().slice(0, 7) === '2027-01';
        fixedExpenses[edelIdx] = {
          ...edel,
          startsOn: edel.startsOn ?? '2027-01-01T00:00:00.000Z',
          lastPaidMonth: sentinel ? '' : edel.lastPaidMonth,
          dueDate: inJan2027 ? edel.dueDate : nextDayOfMonth(1).toISOString(),
        };
        changes.push({ data: fixedExpenseRow(fixedExpenses[edelIdx], userId) });
      }
    } else {
      const edelweiss: FixedExpense = {
        id: `fx_edelweiss_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Edelweiss Recent IPO Fund',
        amount: 100000,
        billingDay: 1,
        category: 'Investments',
        lastPaidMonth: '',
        startsOn: '2027-01-01T00:00:00.000Z',
        dueDate: istDateKey().slice(0, 7) === '2027-01'
          ? new Date(2027, 0, 1).toISOString()
          : nextDayOfMonth(1).toISOString(),
      };
      fixedExpenses.push(edelweiss);
      changes.push({ data: fixedExpenseRow(edelweiss, userId) });
    }

    if (changes.length > 0) {
      useFinanceStore.setState({ fixedExpenses });
      for (const c of changes) {
        const isCreate = 'name' in c.data;
        enqFlush('fixed_expenses', isCreate ? 'create' : 'update', c.data);
      }
    }
    await AsyncStorage.setItem(FIXED_EXPENSE_SCHEDULE_V4_FLAG, 'done');
    console.warn('[FinanceStore] Applied scheduled 2027 fixed expense changes (mid/small ₹500, motilal ₹1,000, Edelweiss SIP live)');
  } catch (e) {
    console.warn('[FinanceStore] applyScheduledFixedExpenseChanges failed:', e);
  }
}

/**
 * Posts due card-EMI charges. For every EMI on every card, each due period
 * (startMonth + k*frequencyMonths, capped by installmentsTotal) whose
 * billing-day charge date has passed gets ONE transaction — deterministic
 * id `emi_<emiId>_<YYYY-MM>`, so replays upsert instead of duplicating —
 * and the charge lands in the card's balance/outstanding, the same totals
 * the editable outstanding amount writes to. Idempotent: called on every
 * finance sync, exits early when nothing is due.
 */
export async function applyDueCardEmis(userId?: string): Promise<void> {
  try {
    const state = useFinanceStore.getState();
    const currentMonth = istDateKey().slice(0, 7);
    const existingTxIds = new Set(state.transactions.map((t) => t.id));
    const newTxs: Transaction[] = [];
    const updatedCards = state.cards.map((card) => {
      let updated = card;
      for (const emi of card.emis ?? []) {
        for (const period of emiDuePeriods(emi, currentMonth)) {
          const txId = emiChargeId(emi.id, period);
          if (existingTxIds.has(txId)) continue;
          // The EMI's own charge day decides the date (default: billing day).
          const chargeDate = emiChargeDate(emi, period, card.billingDay || 1);
          if (chargeDate.getTime() > Date.now()) continue; // this period's charge hasn't happened
          existingTxIds.add(txId);
          newTxs.push({
            id: txId,
            type: 'expense',
            amount: emi.amountPaise,
            currency: 'INR',
            date: chargeDate.toISOString(),
            category: 'EMI',
            notes: `${emi.label} — EMI (${card.name})`,
            source: 'manual',
            linkedCardId: card.id,
          });
          updated = {
            ...updated,
            balance: (updated.balance ?? 0) + emi.amountPaise,
            currentOutstanding: (updated.currentOutstanding ?? 0) + emi.amountPaise,
          };
        }
      }
      return updated;
    });
    if (newTxs.length === 0) return;
    useFinanceStore.setState({
      cards: updatedCards,
      transactions: [...newTxs, ...state.transactions],
    });
    for (const tx of newTxs) {
      enqFlush('transactions', 'create', {
        id: tx.id, type: tx.type, amount: tx.amount, currency: tx.currency,
        date: tx.date, category: tx.category, notes: tx.notes ?? null,
        source: tx.source, user_id: userId || null, linked_card_id: tx.linkedCardId ?? null,
      });
    }
    for (const c of updatedCards) {
      const before = state.cards.find((x) => x.id === c.id);
      if (before && before !== c) enqFlush('credit_cards', 'update', cardToRow(c, userId));
    }
    console.warn(`[FinanceStore] Posted ${newTxs.length} due card EMI charge(s)`);
  } catch (e) {
    console.warn('[FinanceStore] applyDueCardEmis failed:', e);
  }
}

const FIXED_EXPENSES_FIX_V5_FLAG = 'meridian-fixed-expense-fixes-v5';

/**
 * One-time seed (v5): adds the Edelweiss Recent IPO Fund SIP (₹1,000,
 * category Investments, due on the 1st) as a monthly fixed expense. Before
 * 2027-01-01 it is seeded parked — lastPaidMonth '2026-12' with a
 * 2027-01-01 due date — so December forecasts and reminders ignore it; it
 * goes live on 1 Jan 2027 when applyScheduledFixedExpenseChanges clears the
 * parked month. If first run on/after 2027-01-01 it is created active.
 * Runs AFTER the cloud pull and enqueues the full row to Supabase; guarded
 * by its own AsyncStorage flag and by name, so it never duplicates or
 * overwrites an existing row.
 */
export async function seedFixedExpenseFixesV5(userId?: string): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(FIXED_EXPENSES_FIX_V5_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    const exists = state.fixedExpenses.some((f) =>
      (f.name || '').toLowerCase().includes('edelweiss')
    );
    if (!exists) {
      const parked = istDateKey() < SCHEDULE_V4_EFFECTIVE;
      const edelweiss: FixedExpense = {
        id: `fx_edelweiss_${Math.random().toString(36).substring(2, 8)}`,
        name: 'Edelweiss Recent IPO Fund',
        amount: 100000, // ₹1,000
        billingDay: 1,
        category: 'Investments',
        // Not paid in December — it starts 2027-01-01 (startsOn, not a
        // fake paid month).
        lastPaidMonth: '',
        startsOn: parked ? '2027-01-01T00:00:00.000Z' : undefined,
        dueDate: parked ? new Date(2027, 0, 1).toISOString() : nextDayOfMonth(1).toISOString(),
      };
      useFinanceStore.setState((s) => ({ fixedExpenses: [...s.fixedExpenses, edelweiss] }));
      enqFlush('fixed_expenses', 'create', fixedExpenseRow(edelweiss, userId));
      console.warn('[FinanceStore] Seeded Edelweiss Recent IPO Fund SIP ₹1,000 (due 1st monthly, from 2027-01-01)');
    }
    await AsyncStorage.setItem(FIXED_EXPENSES_FIX_V5_FLAG, 'done');
  } catch (e) {
    console.warn('[FinanceStore] seedFixedExpenseFixesV5 failed:', e);
  }
}

const CARD_AMC_FIX_FLAG = 'meridian-card-amc-fixes-v1';

/**
 * One-time data fix for credit card annual charges (AMC):
 * - "SBI Cashback" card: AMC ₹1,180, due on December 2nd.
 * - All other cards: marked LTF (Lifetime Free), AMC date Jan 1st.
 * Guarded by an AsyncStorage flag so it runs once. Changes stay local;
 * the login sync (seedSupabase) pushes them to the cloud via upsert.
 */
export async function seedCardAmcFixes(): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(CARD_AMC_FIX_FLAG);
    if (flag === 'done') return;

    const state = useFinanceStore.getState();
    let changed = false;

    const nextOccurrence = (month: number, day: number): string => {
      const now = new Date();
      const candidate = new Date(now.getFullYear(), month - 1, day, 0, 0, 0, 0);
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (candidate.getTime() < todayStart.getTime()) {
        candidate.setFullYear(now.getFullYear() + 1);
      }
      return candidate.toISOString();
    };

    const cards = state.cards.map((c) => {
      const name = (c.name || '').toLowerCase();
      if (name.includes('sbi') && name.includes('cashback')) {
        if (c.annualCharge !== 118000 || c.isLtf) {
          changed = true;
          return {
            ...c,
            annualCharge: 118000,
            annualChargeDate: c.annualChargeDate || nextOccurrence(12, 2),
            isLtf: false,
          };
        }
      } else if (!c.isLtf && (c.annualCharge ?? 0) === 0 && !c.annualChargeDate) {
        changed = true;
        return {
          ...c,
          annualCharge: c.annualCharge ?? 0,
          annualChargeDate: c.annualChargeDate || nextOccurrence(1, 1),
          isLtf: true,
        };
      } else if (c.isLtf && (c.annualCharge ?? 0) > 0) {
        changed = true;
        return { ...c, isLtf: false };
      } else if (!c.isLtf && (c.annualCharge ?? 0) === 0) {
        changed = true;
        return { ...c, isLtf: true };
      }
      return c;
    });

    if (changed) {
      useFinanceStore.setState({ cards });
      console.warn('[FinanceStore] Applied card AMC fixes (SBI Cashback ₹1,180 on Dec 2; others LTF Jan 1)');
    }
    await AsyncStorage.setItem(CARD_AMC_FIX_FLAG, 'done');
  } catch (e) {
    console.warn('[FinanceStore] seedCardAmcFixes failed:', e);
  }
}
