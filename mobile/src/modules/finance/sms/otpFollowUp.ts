/**
 * otpFollowUp — "an OTP was used, did the payment actually go through?"
 *
 * When a card OTP arrives and no spend/payment alert follows it, the user is
 * asked to confirm. These helpers decide which OTPs are worth asking about
 * and when an OTP has been answered by a later transaction message.
 *
 * Pure: no timers, no notifications. The native capture layer schedules the
 * actual reminder; the app re-evaluates the same rules when it opens.
 */
import type { ParsedCardSms } from './cardSms';

/** A transaction alert after this long counts as the OTP's outcome. */
export const OTP_MATCH_WINDOW_MS = 30 * 60 * 1000;
/** Ask only when nothing arrived within this window. */
export const OTP_ASK_AFTER_MS = 10 * 60 * 1000;

export type OtpAnswer = 'yes' | 'no';
export type OtpQuestionStatus = 'open' | 'answered' | 'resolved';

export interface OtpQuestion {
  /** Same id as the OTP message, so a native answer can find it back. */
  id: string;
  issuer: string | null;
  bankKey: string | null;
  cardLast4: string | null;
  /** Epoch ms of the OTP message. */
  at: number;
  status: OtpQuestionStatus;
  answer?: OtpAnswer;
  answeredAt?: number;
  /** Id of the transaction message that resolved it, when there was one. */
  resolvedBy?: string;
}

const TRANSACTIONISH =
  /\b(transaction|txn|payment|purchase|spend|merchant|amount|debited|credited)\b|₹|\bINR\b|\bRs\b/i;
const LOGINISH = /\b(login|log\s*in|sign\s*in|registration|register|password|reset|beneficiary|profile)\b/i;

/**
 * True for OTPs that look like they belong to a card transaction. Login and
 * registration OTPs are ignored so the question does not become noise.
 */
export function isTransactionOtp(otp: ParsedCardSms): boolean {
  if (!otp.isOtp) return false;
  const text = otp.redactedBody;
  if (LOGINISH.test(text) && !TRANSACTIONISH.test(text)) return false;
  return TRANSACTIONISH.test(text);
}

/** True when `event` is the transaction the OTP was issued for. */
export function otpMatchesEvent(otp: ParsedCardSms, event: ParsedCardSms): boolean {
  if (otp.id === event.id) return false;
  if (event.isOtp) return false;
  if (event.kind !== 'spend' && event.kind !== 'payment' && event.kind !== 'refund' && event.kind !== 'credit') {
    return false;
  }
  const delta = event.receivedAt - otp.receivedAt;
  if (delta < 0 || delta > OTP_MATCH_WINDOW_MS) return false;
  if (otp.bankKey && event.bankKey && otp.bankKey !== event.bankKey) return false;
  if (otp.cardLast4 && event.cardLast4 && otp.cardLast4 !== event.cardLast4) return false;
  // With neither a bank nor a card match there is no evidence they belong together.
  return Boolean(otp.bankKey || otp.cardLast4);
}

/**
 * The OTP to ask about: transaction-like, old enough, still unanswered by any
 * captured transaction alert.
 */
export function otpNeedsAnswer(
  otp: ParsedCardSms,
  events: ParsedCardSms[],
  now: number,
): boolean {
  if (!isTransactionOtp(otp)) return false;
  if (now - otp.receivedAt < OTP_ASK_AFTER_MS) return false;
  return !events.some((event) => otpMatchesEvent(otp, event));
}

/** Build the question row for an OTP message. */
export function makeOtpQuestion(otp: ParsedCardSms): OtpQuestion {
  return {
    id: otp.id,
    issuer: otp.issuer,
    bankKey: otp.bankKey,
    cardLast4: otp.cardLast4,
    at: otp.receivedAt,
    status: 'open',
  };
}
