/**
 * cardSms — parsing of Indian bank/card SMS alerts into a structured event.
 *
 * Security is the first rule of this module: the OTP code, CVV, PIN, expiry
 * date and the full card number are NEVER part of the returned data. They are
 * redacted before any field is extracted, and the parsed result only ever
 * carries the card's last four digits.
 *
 * Pure and offline: no network, no AI, no SMS permission of its own.
 */

export type SmsSource = 'sms' | 'notification' | 'inbox' | 'email';

export type CardSmsKind =
  | 'spend'
  | 'payment'
  | 'refund'
  | 'credit'
  | 'declined'
  | 'otp'
  | 'statement'
  | 'balance'
  | 'unknown';

export type SmsConfidence = 'high' | 'medium' | 'low';

/** One message as handed over by the native capture layer. */
export interface RawCardSms {
  id: string;
  sender: string;
  body: string;
  /** Epoch milliseconds. */
  receivedAt: number;
  source: SmsSource;
}

/** The parsed, privacy-scrubbed view of one message. */
export interface ParsedCardSms {
  id: string;
  source: SmsSource;
  sender: string;
  receivedAt: number;
  issuer: string | null;
  bankKey: string | null;
  cardLast4: string | null;
  /** Bank-account last four ("A/c XX0955") when the message is about an account. */
  accountLast4: string | null;
  kind: CardSmsKind;
  /** Transaction / payment amount in paise. */
  amountPaise: number | null;
  merchant: string | null;
  /** Transaction date as YYYY-MM-DD (falls back to the received date). */
  eventDate: string;
  /** The bank/UPI reference from the message, when one is present. */
  refId: string | null;
  availableLimitPaise: number | null;
  availableBalancePaise: number | null;
  billAmountPaise: number | null;
  minimumDuePaise: number | null;
  dueDate: string | null;
  isOtp: boolean;
  confidence: SmsConfidence;
  /** The message with every security detail masked. Safe to persist/share. */
  redactedBody: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** DLT sender ids (AX-SBICRD-S, JM-HSBCIN-S…) → issuer. Longest keys first. */
const ISSUER_SENDERS: Array<{ re: RegExp; issuer: string; bankKey: string }> = [
  { re: /SBICRD|SBICARD|SBI\s*CARD/i, issuer: 'SBI Card', bankKey: 'sbi_card' },
  // SBI's BANK senders (SBIBK / SBIBNK / SBIN) are not the card: without
  // this, a plain "Available balance in your SBI Bank A/c" alert had no
  // bank key and could never find its account.
  { re: /SBIBK|SBIBNK|SBIN\b|STATE\s*BANK/i, issuer: 'State Bank of India', bankKey: 'sbi' },
  { re: /HDFCBK|HDFC/i, issuer: 'HDFC Bank', bankKey: 'hdfc' },
  { re: /HSBCIN|HSBC/i, issuer: 'HSBC', bankKey: 'hsbc' },
  { re: /ICICIB|ICICI/i, issuer: 'ICICI Bank', bankKey: 'icici' },
  { re: /AMEX|AXISAMEX/i, issuer: 'American Express', bankKey: 'amex' },
  { re: /AXISBK|AXIS/i, issuer: 'Axis Bank', bankKey: 'axis' },
  { re: /KOTAKB|KOTAK/i, issuer: 'Kotak Mahindra Bank', bankKey: 'kotak' },
  { re: /IDFCFB|IDFC/i, issuer: 'IDFC FIRST Bank', bankKey: 'idfc' },
  { re: /RBLBNK|RBL/i, issuer: 'RBL Bank', bankKey: 'rbl' },
  { re: /YESBNK|YES\s*BANK/i, issuer: 'YES Bank', bankKey: 'yes' },
  { re: /FEDBNK|FEDERAL/i, issuer: 'Federal Bank', bankKey: 'federal' },
  { re: /BOBTXN|BOBSMS|BARODA/i, issuer: 'Bank of Baroda', bankKey: 'bob' },
  { re: /PNBSMS|PUNJAB/i, issuer: 'Punjab National Bank', bankKey: 'pnb' },
  { re: /CNRBSMS|CANARA/i, issuer: 'Canara Bank', bankKey: 'canara' },
  { re: /INDUSB|INDUSIND/i, issuer: 'IndusInd Bank', bankKey: 'indusind' },
  { re: /CENTBK|CENTRAL\s*BANK/i, issuer: 'Central Bank of India', bankKey: 'central' },
  { re: /IDBIBK|IDBI/i, issuer: 'IDBI Bank', bankKey: 'idbi' },
  { re: /AUBANK|AU\s*SMALL/i, issuer: 'AU Small Finance Bank', bankKey: 'au' },
  { re: /PAYTMBK|PAYTM/i, issuer: 'Paytm', bankKey: 'paytm' },
];

/** Body fallback when the sender is a plain number or a short code. */
const ISSUER_BODIES: Array<{ re: RegExp; issuer: string; bankKey: string }> = [
  { re: /SBI\s*Card/i, issuer: 'SBI Card', bankKey: 'sbi_card' },
  { re: /\bSBI\s*Bank\b|State\s*Bank\s*of\s*India/i, issuer: 'State Bank of India', bankKey: 'sbi' },
  { re: /HDFC\s*Bank/i, issuer: 'HDFC Bank', bankKey: 'hdfc' },
  { re: /HSBC/i, issuer: 'HSBC', bankKey: 'hsbc' },
  { re: /ICICI\s*Bank/i, issuer: 'ICICI Bank', bankKey: 'icici' },
  { re: /Axis\s*Bank/i, issuer: 'Axis Bank', bankKey: 'axis' },
  { re: /Kotak/i, issuer: 'Kotak Mahindra Bank', bankKey: 'kotak' },
  { re: /American\s*Express|Amex/i, issuer: 'American Express', bankKey: 'amex' },
  { re: /IDFC/i, issuer: 'IDFC FIRST Bank', bankKey: 'idfc' },
  { re: /RBL\s*Bank/i, issuer: 'RBL Bank', bankKey: 'rbl' },
  { re: /YES\s*Bank/i, issuer: 'YES Bank', bankKey: 'yes' },
  { re: /Federal\s*Bank/i, issuer: 'Federal Bank', bankKey: 'federal' },
  { re: /Bank\s*of\s*Baroda/i, issuer: 'Bank of Baroda', bankKey: 'bob' },
  { re: /Punjab\s*National/i, issuer: 'Punjab National Bank', bankKey: 'pnb' },
  { re: /Canara\s*Bank/i, issuer: 'Canara Bank', bankKey: 'canara' },
  { re: /IndusInd/i, issuer: 'IndusInd Bank', bankKey: 'indusind' },
  { re: /Amazon\s*Pay/i, issuer: 'Amazon Pay', bankKey: 'amazon_pay' },
  { re: /HP\s*PAY|HPCL|Hindustan\s*Petroleum/i, issuer: 'HP Pay', bankKey: 'hp_pay' },
];

/** Collapse the whitespace weirdness of SMS gateways into single spaces. */
export function normalizeSmsText(text: string): string {
  return (text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const OTP_CODE_PATTERNS: RegExp[] = [
  /\b(\d{4,8})\s+is\s+(?:the\s+|your\s+)?(?:OTP|one[\s-]?time\s*(?:password|passcode)|verification\s*code|code)\b/gi,
  /\b(?:OTP|one[\s-]?time\s*(?:password|passcode)|verification\s*code|security\s*code)\b[^\d\n]{0,40}?(\d{4,8})\b/gi,
  /\b(?:OTP|code)\s*(?:is|:)\s*(\d{4,8})\b/gi,
];

/** True when the message carries a one-time password (OTP). */
export function isOtpMessage(text: string): boolean {
  const t = normalizeSmsText(text);
  if (!/\b(otp|one[\s-]?time\s*(password|passcode)|verification\s*code)\b/i.test(t)) {
    // "123456 is your code" style without the word OTP is too ambiguous.
    return false;
  }
  if (OTP_CODE_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(t);
  })) {
    return true;
  }
  // The native capture layer masks the code before spooling; the mask
  // itself is proof that this is an OTP message.
  return /•{4,}/.test(t);
}

/**
 * Mask a card number, keeping only the last four digits. Amounts (which have
 * a decimal part or a currency marker) are never touched.
 */
function maskCardNumbers(text: string): string {
  return text.replace(/(\d[ -]?){12,18}\d/g, (match: string, _g1: string, offset: number, full: string) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return match;
    const before = full.slice(Math.max(0, offset - 5), offset).toLowerCase();
    const after = full.slice(offset + match.length, offset + match.length + 4);
    // Skip amounts such as 1234567.00 or numbers right after a currency mark.
    if (/[.,]\d/.test(match) || /(rs|inr|₹)\s*$/.test(before) || /^\s*\.\d/.test(after)) return match;
    return `•••• ${digits.slice(-4)}`;
  });
}

/**
 * Remove every security detail from a message:
 * OTP code, CVV, PIN, expiry date and the full card number.
 */
export function redactSensitive(text: string): string {
  let out = normalizeSmsText(text);
  // Decided before the code is masked: afterwards the digits are gone and
  // the pattern would no longer recognise the message as an OTP.
  const otpish = isOtpMessage(out);

  for (const re of OTP_CODE_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, (m, code: string) => m.replace(code, '••••••'));
  }
  // CVV / CVC.
  out = out.replace(/\b(cvv|cvc|security\s*code)\b[^\d\n]{0,8}\d{3,4}/gi, '$1 •••');
  // ATM / UPI / card PIN.
  out = out.replace(/\b(?:atm\s*|card\s*|upi\s*)?pin\b[^\d\n]{0,8}\d{4,6}/gi, (m) => `${/upi/i.test(m) ? 'UPI ' : /atm/i.test(m) ? 'ATM ' : ''}PIN ••••`);
  // Expiry date.
  out = out.replace(/\b(?:exp(?:iry)?(?:\s*date)?|valid\s*(?:thru|till|upto))\b[^\d\n]{0,10}\d{1,2}\s*[/-]\s*\d{2,4}/gi, 'EXP ••/••');

  out = maskCardNumbers(out);

  // In an OTP message, any remaining 4-8 digit run is a code too.
  if (otpish) {
    out = out.replace(/\b\d{4,8}\b/g, '••••••');
  }
  return out.trim();
}

function toPaise(raw: string): number | null {
  const value = parseFloat(raw.replace(/,/g, ''));
  if (isNaN(value)) return null;
  return Math.round(value * 100);
}

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** Parse the first Indian-format date in the text (DD/MM/YY or DD MMM YY). */
export function parseSmsDate(text: string, now: Date = new Date()): string | null {
  const numeric = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/.exec(text);
  if (numeric) {
    const day = parseInt(numeric[1], 10);
    const month = parseInt(numeric[2], 10);
    let year = parseInt(numeric[3], 10);
    if (year < 100) year += 2000;
    const iso = isoDate(year, month, day);
    if (iso) return iso;
  }
  // Loop over every "12 Mar" candidate: an earlier token like "10 mins"
  // must not hide a real date later in the message.
  // The separator is optional: HSBC writes "13DEC" with none at all.
  const namedRe = /(\d{1,2})\s*[-\s]?\s*([A-Za-z]{3,9})(?:\s*[-\s,]\s*(\d{2,4}))?/g;
  let named: RegExpExecArray | null;
  while ((named = namedRe.exec(text)) !== null) {
    const day = parseInt(named[1], 10);
    const month = MONTHS[named[2].slice(0, 3).toLowerCase()];
    if (!month) continue;
    let year = named[3] ? parseInt(named[3], 10) : now.getFullYear();
    if (year < 100) year += 2000;
    const iso = isoDate(year, month, day);
    if (iso) return iso;
  }
  return null;
}

/** Card last-four digits, never the full number. */
export function extractCardLast4(text: string): string | null {
  const full = /(?:^|\D)((?:\d[ -]?){15}\d)(?!\d)/.exec(text);
  if (full) {
    const digits = full[1].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19) return digits.slice(-4);
  }
  const patterns: RegExp[] = [
    /ending\s*(?:with|in)?\s*(\d{4})\b/i,
    /\bXX+(\d{4})\b/i,
    /\b[Xx*•]{2,}[\s-]+(\d{4})\b/,
    /\b[*•xX]{2,}\s*(\d{4})\b/,
    /card\s*(?:no\.?|number)?\s*[:-]?\s*(?:xx+|\*+)?\s*(\d{4})\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m[1];
  }
  return null;
}

/** Bank-account last four ("A/c XX0955", "account ending 0955"), never more. */
export function extractAccountLast4(text: string): string | null {
  const m =
    /(?:a\/c|account)\s*(?:no\.?)?\s*(?:ending\s*(?:with|in)?\s*)?(?:xx+|\*+|x+)?\s*(\d{4})\b/i.exec(text);
  return m ? m[1] : null;
}

/** First currency-marked amount, preferring the usual amount-then-currency order. */
export function extractTransactionAmount(text: string): number | null {
  const re = /(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 45), m.index).toLowerCase();
    if (/(available|avl\.?)\s*(limit|bal(?:ance)?)?\s*(is|:)?\s*$/.test(before)) continue;
    if (/(outstanding|total\s+due|amount\s+due|minimum\s+due)\s*(is|:)?\s*$/.test(before)) continue;
    const paise = toPaise(m[1]);
    if (paise != null && paise > 0) return paise;
  }
  // Some banks put the unit after the number ("500.00 INR debited").
  const tail = /([\d,]+(?:\.\d{1,2})?)\s*(?:INR|Rs\.?)\b/i.exec(text);
  if (tail) {
    const before = text.slice(Math.max(0, tail.index - 45), tail.index).toLowerCase();
    if (!/(available|avl\.?|outstanding|total\s+due|amount\s+due|minimum\s+due)/.test(before)) {
      const paise = toPaise(tail[1]);
      if (paise != null && paise > 0) return paise;
    }
  }
  return null;
}

function extractMoneyNear(text: string, re: RegExp): number | null {
  const m = re.exec(text);
  return m ? toPaise(m[1]) : null;
}

/** First currency-marked amount anywhere in the text. */
function firstCurrencyAmount(text: string): number | null {
  const m = /(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  return m ? toPaise(m[1]) : null;
}

/**
 * Reference numbers are the event's identity when present: the same UPI /
 * RRN / txn ref is one event, different refs are different events (three
 * identical ₹500 payments carry three refs).
 */
const REF_PATTERNS = [
  /\bUPI\s*(?:ref(?:erence)?(?:\s*(?:no|id))?)?\s*[:#-]?\s*(\d{6,})\b(?!@)/i,
  /\bRRN\s*[:#-]?\s*(\d{6,})\b/i,
  // Banks often mask their own ref ("Q…2491" / "Q•••2491", "ref no." with a
  // dot), so the token may contain separators between alphanumerics.
  /\b(?:ref(?:erence)?\s*(?:no|number|id)|txn\s*(?:id|no)|transaction\s*(?:id|no))\s*[.:#-]?\s*([A-Z0-9][A-Z0-9.•*xX-]{2,}[A-Z0-9])\b/i,
];

function extractRefId(text: string): string | null {
  for (const re of REF_PATTERNS) {
    const m = re.exec(text);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return null;
}

const AVAILABLE_LIMIT_RE =
  /(?:available|avl)\.?\s*limit\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const AVAILABLE_BALANCE_RE =
  /(?:available|avl)\.?\s*(?:bal(?:ance)?)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
/** Wallet top-ups report the wallet's balance ("your current HP PAY balance is Rs. 323.40"). */
const WALLET_BALANCE_RE =
  /(?:current\s+)?(?:HP\s*PAY|wallet)\s*(?:account\s*)?balance\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
/** Amazon Pay statements split the balance: Wallet / Gift Cards / Vouchers. */
const AMAZON_PAY_GC_RE =
  /gift\s*cards?\s*(?:balance)?\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const BILL_AMOUNT_RE =
  /(?:total\s+amount\s+due|total\s+due|amount\s+due|due\s+amount)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const MIN_DUE_RE =
  /(?:minimum\s+(?:amount\s+)?due|min\.?\s+due)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const DUE_DATE_RE =
  /(?:payment\s+due\s+date|due\s+date)\s*(?:is|:)?\s*([\d]{1,2}[/\-.][\d]{1,2}[/\-.][\d]{2,4}|[\d]{1,2}\s*[A-Za-z]{3,9}\s*[\d]{2,4})/i;

/** Detect the kind of event the message describes. */
export function detectKind(text: string, otp: boolean): CardSmsKind {
  if (otp) return 'otp';
  if (/\b(declined|failed|not\s+processed|insufficient|unable\s+to\s+process|transaction\s+could\s+not)\b/i.test(text)) {
    return 'declined';
  }
  // A wallet top-up reports the wallet's new balance: the actionable number
  // is that balance, not the recharge amount.
  if (/\bwallet\b/i.test(text) && /\brecharg/i.test(text)) {
    return 'balance';
  }
  // Bill-payment reminders ("due today", "avoid late charges") are notices,
  // not money movement. Checked before the payment verbs so "bill payment"
  // in a reminder does not read as a completed payment.
  const billReminder =
    /\b(?:bill\s+(?:payment\s+)?reminder|due\s+(?:today|tomorrow|amount)|avoid\s+late|pay\s+on\s+time)\b/i.test(text);
  if (billReminder && !/\b(?:received|successful|success|credited|paid|thank\s+you\s+for\s+paying)\b/i.test(text)) {
    return 'statement';
  }
  if (/\b(total\s+amount\s+due|minimum\s+(?:amount\s+)?due|payment\s+due\s+date|statement\s+(?:is|for|has|generated|of))\b/i.test(text)) {
    return 'statement';
  }
  if (/\b(payment\s+(?:of\s+[\d,.]+\s+)?(?:has\s+been\s+)?received|received\s+payment|payment\s+received|credited\s+to\s+your\s+.*card|bbps|bill\s+payment|payment\s+successful)\b/i.test(text)) {
    return 'payment';
  }
  if (/\b(refund|reversed|cashback\s+credited|chargeback)\b/i.test(text)) {
    return 'refund';
  }
  // Amount + Dr/Cr suffix without a verb ("Rs 500.00 Dr").
  if (/(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?\s*(?:dr|debit)\b/i.test(text)) {
    return 'spend';
  }
  if (/(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?\s*(?:cr|credit)\b/i.test(text)) {
    return 'credit';
  }
  if (/\b(spent|debited|deducted|charged|purchase|paid\s+(?:at|to)|sent\s+to|transferred\s+to|txn\s+of|transaction\s+of|withdrawn|swiped|used\s+(?:at|for|on)|emi|instal?lment)\b/i.test(text)) {
    return 'spend';
  }
  // "Thank you for using HSBC Debit Card … for INR 883.00" carries no
  // spend verb at all, only the card + amount.
  if (/\busing\s+[A-Za-z0-9 .*•xX]{0,40}card\b/i.test(text)) {
    return 'spend';
  }
  if (/\b(credited|deposited)\b/i.test(text)) {
    return 'credit';
  }
  // A wallet statement lists its balances ("Updated Amazon Pay Balance …
  // Wallet … Gift Cards …"): it reports balances, not a spend. Checked after
  // the transaction verbs so a real spend that mentions a wallet stays one.
  if (/\bbalance\b/i.test(text) && /(gift\s*cards?|wallet)/i.test(text)) {
    return 'balance';
  }
  // A pure balance alert ("Available Bal in HDFC Bank A/c XX0955 … is INR …")
  // carries no transaction at all. Checked after every transaction verb so a
  // spend that merely mentions the available balance stays a spend.
  if (
    /\b(available|avl)\.?\s*bal(?:ance)?\b/i.test(text) ||
    (/\ba\/c\b/i.test(text) && /\bbal(?:ance)?\b/i.test(text))
  ) {
    return 'balance';
  }
  return 'unknown';
}

const MERCHANT_STOP_WORDS = /^(your|the|a|an|account|card|credit|debit|bank|sbi|hdfc|icici|axis|kotak|hsbc|clearing|cheque)\b/i;

/**
 * A bank's own mailbox, never a payee. "Drop an email to help@slice.bank.in"
 * reads as a "to <vpa>" to the extractor, and every Slice message was then
 * named HELP@SLICE.BANK.IN (and a rename of it leaked to all of them).
 */
const SUPPORT_MAILBOX =
  /^(?:help|support|care|customercare|customer\.?care|noreply|no-?reply|info|grievance|contact|feedback|service|mailer|mail|email)$/i;

/** The UPI id after at/to/from-VPA, when the message names one. */
export function extractVpa(text: string): string | null {
  const re = /\b(?:at|to|towards|from\s+vpa|paid\s+to|pay\s+to)\s+\*?([a-z0-9][a-z0-9._-]*@[a-z]{2,})\b/gi;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!SUPPORT_MAILBOX.test(m[1].split('@')[0])) return m[1];
  }
  return null;
}

/** Merchant / payee name after "at", "to" or "towards". */
export function extractMerchant(text: string): string | null {
  const cleaned = text
    .replace(/\btrxn\.?[\s\S]*$/i, ' ')
    .replace(/\bto\s+report[\s\S]*$/i, ' ')
    .replace(/\bfor\s+more[\s\S]*$/i, ' ')
    // Bank boilerplate that follows the real content.
    .replace(/\b(?:cheques?|subject\s+to|clearing)\b[\s\S]*$/i, ' ');
  // A UPI id is the real payee name; VPA forms ("paid to abc@ybl") win over
  // the prose around them, and the user's rename of it is learned later.
  const vpa = extractVpa(cleaned);
  if (vpa) return vpa.toUpperCase();

  const patterns: RegExp[] = [
    // An explicit field is the merchant, whatever prose surrounds it.
    /\b(?:merchant|payee|beneficiary)\s*(?:name)?\s*[:-]?\s+([A-Za-z0-9][A-Za-z0-9&*.'_\- ]{1,80}?)(?:\s+on\s|\s*,|\s*\.|$)/i,
    /\bat\s+([A-Za-z0-9][A-Za-z0-9&*.'_\- ]{1,80}?)(?:\s+on\s|\s*,|\s*\.|$)/i,
    /\btowards\s+([A-Za-z0-9][A-Za-z0-9&*.'_\- ]{1,80}?)(?:\s+on\s|\s*,|\s*\.|$)/i,
    /\bto\s+([A-Za-z0-9][A-Za-z0-9&*.'_\- ]{1,80}?)(?:\s+on\s|\s*,|\s*\.|$)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(cleaned);
    if (!m) continue;
    let name = m[1]
      .replace(/\s+(via|using|for|inr|rs\.?|₹).*$/i, '')
      // A reference tail is not part of the payee: "Miso RRN 123456789012".
      .replace(/\s+\b(?:rrn|ref(?:erence)?|utr|arn|txn|trxn)\b[\s:.#-]*.*$/i, '')
      // Prose after the payee: "to Zepto was successful Hi Krishnasairaj".
      .replace(/\s+\b(?:was|were|is|has|have|successful|success|completed|done|thank(?:s|\s+you)?|regards)\b.*$/i, '')
      .replace(/[.,;:-]+$/, '')
      .trim();
    // The card issuer is not the payee either: "Slice Miso" / "Miso SBI Card"
    // keep only the merchant in the middle.
    const issuerEdge =
      '(?:sbi|hdfc|icici|axis|kotak|hsbc|slice|amex|american\\s+express|visa|mastercard|rupay|onecard)';
    name = name
      .replace(new RegExp(`^${issuerEdge}[\\s:/.-]*`, 'i'), '')
      .replace(new RegExp(`[\\s:/.-]*${issuerEdge}$`, 'i'), '')
      .trim();
    if (name.length < 2 || MERCHANT_STOP_WORDS.test(name)) continue;
    if (/credit card|debit card|card ending|bank a\/c|your card|thank you/i.test(name)) continue;
    // Boilerplate that follows the real content ("to avoid late charges",
    // "reply STOP to unsubscribe", "to talk to us, drop an email") is never
    // a merchant.
    if (/\b(?:avoid|late\s+charges|pay\s+on\s+time|unsubscribe|reply\s+stop|view\s+bill|click|http|customer\s+care|due\s+amount|talk\s+to\s+us|drop\s+an?\s+email|email\s+us|write\s+to\s+us)\b/i.test(name)) continue;
    // An institution is not a merchant: "credited to your SBI Card",
    // "received on Axis Bank" are the bank talking about itself.
    const institution = /\b(bank|card|account|a\/c)\b/i.test(name);
    const personal = /\b(your|my)\b/i.test(name);
    if (institution && (personal || name.split(/\s+/).length <= 3)) continue;
    return name.toUpperCase();
  }

  // No payee phrase, but the message still names a VPA somewhere
  // ("UPI:abc@ybl", "VPA abc@ybl"): that is the payee.
  const anyVpa = /\b([a-z0-9][a-z0-9._-]*@[a-z]{2,})\b/gi;
  for (let m = anyVpa.exec(cleaned); m; m = anyVpa.exec(cleaned)) {
    if (!SUPPORT_MAILBOX.test(m[1].split('@')[0])) return m[1].toUpperCase();
  }
  return null;
}

/**
 * Parse one captured message. The returned object never contains the OTP
 * code, CVV, PIN, expiry or the full card number.
 */
export function parseCardSms(raw: RawCardSms, now: Date = new Date()): ParsedCardSms {
  const body = normalizeSmsText(raw.body);
  const sender = normalizeSmsText(raw.sender);
  const otp = isOtpMessage(body);

  let issuer: string | null = null;
  let bankKey: string | null = null;
  for (const entry of ISSUER_SENDERS) {
    if (entry.re.test(sender)) { issuer = entry.issuer; bankKey = entry.bankKey; break; }
  }
  if (!issuer) {
    for (const entry of ISSUER_BODIES) {
      if (entry.re.test(body)) { issuer = entry.issuer; bankKey = entry.bankKey; break; }
    }
  }

  // Extract the last four from the ORIGINAL text, then scrub everything.
  // An A/c number is an account, not a card: keep the two apart so a bank
  // balance alert can never be applied to a credit card.
  const accountLast4 = extractAccountLast4(body);
  const cardLast4 = accountLast4 ? null : extractCardLast4(body);
  const redactedBody = redactSensitive(body);
  const kind = detectKind(redactedBody, otp);

  const amountPaise = otp || kind === 'balance' ? null : extractTransactionAmount(redactedBody);
  const availableLimitPaise = extractMoneyNear(redactedBody, AVAILABLE_LIMIT_RE);
  const availableBalancePaise =
    extractMoneyNear(redactedBody, AVAILABLE_BALANCE_RE) ??
    extractMoneyNear(redactedBody, WALLET_BALANCE_RE) ??
    (/amazon\s*pay/i.test(redactedBody) ? extractMoneyNear(redactedBody, AMAZON_PAY_GC_RE) : null) ??
    (kind === 'balance' ? firstCurrencyAmount(redactedBody) : null);
  const billAmountPaise = extractMoneyNear(redactedBody, BILL_AMOUNT_RE);
  const minimumDuePaise = extractMoneyNear(redactedBody, MIN_DUE_RE);
  const dueDateMatch = DUE_DATE_RE.exec(redactedBody);
  // No date in the message → the IST day it arrived (the app is IST-first).
  const istDay = new Date(raw.receivedAt + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dueDate = dueDateMatch
    ? parseSmsDate(dueDateMatch[1], now)
    : /\bdue\s+today\b/i.test(redactedBody)
      ? istDay
      : /\bdue\s+tomorrow\b/i.test(redactedBody)
        ? new Date(new Date(istDay + 'T00:00:00Z').getTime() + 86_400_000).toISOString().slice(0, 10)
        : null;
  const eventDate = parseSmsDate(redactedBody, now) ?? istDay;
  const refId = extractRefId(redactedBody);

  // A balance alert has no merchant; "subject to clearing" is boilerplate.
  const merchant = otp || kind === 'balance' ? null : extractMerchant(redactedBody);

  let confidence: SmsConfidence = 'low';
  if (bankKey && (amountPaise != null || kind === 'otp')) {
    confidence = cardLast4 || kind === 'payment' || kind === 'otp' ? 'high' : 'medium';
  } else if (bankKey || amountPaise != null) {
    confidence = 'medium';
  }
  // A statement carries its own amounts (bill + minimum due), so a parsed
  // statement is as good as a spend even though `amountPaise` is null.
  if (kind === 'statement' && billAmountPaise != null && bankKey) confidence = 'high';
  // A balance alert is an absolute figure: safe to apply when it was read.
  if (kind === 'balance' && availableBalancePaise != null && bankKey) confidence = 'high';

  return {
    id: raw.id,
    source: raw.source,
    sender,
    receivedAt: raw.receivedAt,
    issuer,
    bankKey,
    cardLast4,
    accountLast4,
    kind,
    amountPaise,
    merchant,
    eventDate,
    refId,
    availableLimitPaise,
    availableBalancePaise,
    billAmountPaise,
    minimumDuePaise,
    dueDate,
    isOtp: otp,
    confidence,
    redactedBody,
  };
}

/**
 * Coarse grouping key kept on each review entry: kind · amount · card ·
 * date · 10-minute bucket. The store's dedupe itself weighs channel and
 * exact time, because the same text can be three separate payments.
 */
export function smsFingerprint(parsed: ParsedCardSms): string {
  const bucket = Math.floor(parsed.receivedAt / (10 * 60 * 1000));
  return [
    parsed.kind,
    parsed.amountPaise ?? '',
    parsed.cardLast4 ?? parsed.accountLast4 ?? '',
    parsed.eventDate,
    bucket,
  ].join('|');
}

/** A short human label for the event kind. */
export function smsKindLabel(kind: CardSmsKind): string {
  switch (kind) {
    case 'spend': return 'Spend';
    case 'payment': return 'Payment';
    case 'refund': return 'Refund';
    case 'credit': return 'Credit';
    case 'declined': return 'Declined';
    case 'otp': return 'OTP';
    case 'statement': return 'Statement';
    case 'balance': return 'Balance';
    default: return 'Message';
  }
}
