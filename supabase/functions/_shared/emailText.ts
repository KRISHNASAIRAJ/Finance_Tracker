/**
 * emailText — turn a bank email into safe, storable text.
 *
 * Security first, exactly like the SMS pipeline:
 *  - an OTP / verification mail is recognized BEFORE anything is kept and is
 *    dropped entirely (the code never reaches storage, logs or the app),
 *  - everything else is reduced to plain text: no HTML, no links, no tracking
 *    pixels, OTP codes, CVV/PIN/expiry and the full card number masked (only
 *    the last four digits survive).
 *
 * Pure TypeScript with no Deno or Node APIs, so it is unit-testable.
 */

const OTP_WORD =
  /\b(otp|one[-\s]?time\s*(?:password|passcode)|verification\s*code|security\s*code)\b/i;

const OTP_PATTERNS: RegExp[] = [
  /\b(\d{4,8})\s+is\s+your\s+(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|code)\b/i,
  /\b(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|security\s*code)\b[^\d\n]{0,24}?(\d{4,8})\b/i,
  /\b(?:OTP|code)\s*(?:is|:)\s*(\d{4,8})\b/i,
];

const CVV = /\b(?:cvv|cvc|security\s*code)\b[^\d\n]{0,8}\d{3,4}/i;
const PIN = /\b(?:atm\s*|card\s*|upi\s*)?pin\b[^\d\n]{0,8}\d{4,6}/i;
const EXPIRY =
  /\b(?:exp(?:iry)?(?:\s*date)?|valid\s*(?:thru|till|upto))\b[^\d\n]{0,10}\d{1,2}\s*[/-]\s*\d{2,4}/i;
const CARD_NUMBER = /(\d[ -]?){12,18}\d/;
const STANDALONE_CODE = /\b\d{4,8}\b/;
const URL = /\bhttps?:\/\/[^\s<>"')]+/gi;

/** A fresh global copy of a pattern (safe repeated use, no lastIndex state). */
function globalRe(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
}

/** True when the text carries an OTP / verification code. */
export function isOtpText(text: string): boolean {
  return OTP_WORD.test(text) && OTP_PATTERNS.some((re) => re.test(text));
}

/** HTML → readable plain text: no tags, scripts, styles or links. */
export function htmlToText(html: string): string {
  return (html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(Number(n)))
    .replace(URL, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** Mask every security detail; only the card's last four digits survive. */
export function redactEmail(text: string): string {
  let out = (text || '').replace(/\s+/g, ' ').trim();
  const otpish = isOtpText(out);
  for (const re of OTP_PATTERNS) {
    out = out.replace(globalRe(re), (m) => m.replace(/\d{4,8}/, '••••••'));
  }
  out = out.replace(globalRe(CVV), (m) => m.replace(/\d{3,4}$/, '•••'));
  out = out.replace(globalRe(PIN), (m) => m.replace(/\d{4,6}$/, '••••'));
  out = out.replace(globalRe(EXPIRY), 'EXP ••/••');
  out = out.replace(globalRe(CARD_NUMBER), (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && !m.includes('.')) {
      return `•••• ${digits.slice(-4)}`;
    }
    return m;
  });
  if (otpish) out = out.replace(globalRe(STANDALONE_CODE), '••••••');
  return out;
}

export interface SafeEmail {
  subject: string;
  text: string;
}

/**
 * The one function the sync uses: HTML → text, OTP mails dropped (null),
 * everything else redacted and bounded.
 */
export function safeEmailText(subject: string, html: string): SafeEmail | null {
  const text = htmlToText(html);
  if (!text) return null;
  if (isOtpText(`${subject}\n${text}`)) return null;
  return {
    subject: redactEmail(subject || '').slice(0, 200),
    text: redactEmail(text).slice(0, 4000),
  };
}
