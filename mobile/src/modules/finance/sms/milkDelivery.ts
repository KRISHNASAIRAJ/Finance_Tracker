/**
 * milkDelivery — Sid's Farm delivery notifications become milk expenses.
 *
 * The Sid's Farm notification says only that an order was delivered: no
 * amount, no payment mode. The daily milk subscription has a fixed price, so
 * the amount is known here, and the actual payment alert (PhonePe, bank or
 * card) is linked when it arrives around the same time instead of being
 * counted twice.
 *
 * The notification text is captured natively (BankNotificationListener) and
 * scrubbed by the same privacy pipeline as SMS before it reaches this module.
 */
import type { ParsedCardSms } from './cardSms';

/**
 * One delivered milk order, in paise (₹66). Edit when the subscription price
 * changes.
 */
export const SIDS_FARM_MILK_PAISE = 6600;

export const SIDS_FARM_MERCHANT = "Sid's Farm";

const FARM = /\bsid'?s\s*farm\b/i;
/** Only an actual delivery earns a milk expense ("has been delivered"). */
const DELIVERED = /\b(delivered|delivery\s+completed)\b/i;
/** Future-tense / in-transit copies are not a delivery yet. */
const NOT_YET = /\b(will\s+be\s+delivered|out\s+for\s+delivery|expected|scheduled|preparing)\b/i;
/** A wallet load or top-up mentions the merchant but is not a delivery. */
const WALLET = /\b(wallet|loaded|top[-\s]?up|recharge)\b/i;
const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** True for a Sid's Farm DELIVERY notification (not a promo, not a wallet load). */
export function isSidsFarmDelivery(sender: string, body: string): boolean {
  if (!(FARM.test(sender) || FARM.test(body))) return false;
  if (WALLET.test(body) || NOT_YET.test(body)) return false;
  return DELIVERED.test(body);
}

/**
 * The delivery date written in the message (YYYY-MM-DD), or null.
 * Indian order: day-month-year, e.g. "your order for 17-12-2026".
 */
export function milkDeliveryDate(body: string): string | null {
  const iso = body.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = body.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const named = body.match(/\b(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})\b/);
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (month) return `${named[3]}-${month}-${named[1].padStart(2, '0')}`;
  }
  return null;
}

/**
 * Rewrite the amount-less delivery notification as a milk spend.
 * Anything else is returned unchanged.
 */
export function asMilkDelivery(parsed: ParsedCardSms): ParsedCardSms {
  if (!isSidsFarmDelivery(parsed.sender, parsed.redactedBody)) return parsed;
  return {
    ...parsed,
    issuer: null,
    bankKey: null,
    cardLast4: null,
    accountLast4: null,
    kind: 'spend',
    amountPaise: SIDS_FARM_MILK_PAISE,
    merchant: SIDS_FARM_MERCHANT,
    isOtp: false,
    confidence: 'high',
  };
}
