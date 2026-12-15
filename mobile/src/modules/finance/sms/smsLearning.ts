/**
 * smsLearning — remembers the user's corrections to the SMS classifier.
 *
 * Bank messages repeat one template with different numbers, so a correction
 * is stored against a number-free template key. The next message from that
 * template opens with the learned type preselected; the parser's original
 * guess is never destroyed.
 */
import type { ParsedCardSms } from './cardSms';
import { extractVpa } from './cardSms';

/** The types the confirm sheet can apply. */
export type SheetKind = 'spend' | 'payment' | 'balance' | 'received';

/** What the sheet would pick from the parser alone. */
export function autoSmsKind(parsed: ParsedCardSms): SheetKind {
  if (parsed.kind === 'balance' || parsed.availableBalancePaise != null) return 'balance';
  if (parsed.kind === 'credit') return 'received';
  if (parsed.kind === 'payment') return 'payment';
  return 'spend';
}

/**
 * A stable signature for one bank template: amounts, dates, account/card
 * numbers, reference ids and punctuation collapse into placeholders, and the
 * first tokens keep the key short enough to stay comparable.
 */
export function smsTemplateKey(body: string): string {
  const tokens = body
    .toLowerCase()
    .replace(/\b(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d{1,2})?/g, ' <amt> ')
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' <date> ')
    .replace(/\b\d[\d,.]*\b/g, ' # ')
    .replace(/[^a-z<>\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  return tokens.slice(0, 12).join(' ');
}

/** The learned type for this message, if its template was corrected before. */
export function learnedSmsKind(
  parsed: ParsedCardSms,
  hints: Record<string, SheetKind>,
): SheetKind | undefined {
  return hints[smsTemplateKey(parsed.redactedBody)];
}

/** The type to preselect: the user's correction wins over the parser. */
export function suggestedSmsKind(
  parsed: ParsedCardSms,
  hints: Record<string, SheetKind>,
): SheetKind {
  return learnedSmsKind(parsed, hints) ?? autoSmsKind(parsed);
}

/** Available type buttons; a learned type is always offered. */
export function smsKindOptions(parsed: ParsedCardSms, learned?: SheetKind): SheetKind[] {
  const base: SheetKind[] =
    parsed.kind === 'balance' || parsed.availableBalancePaise != null
      ? ['balance', 'spend', 'payment']
      : parsed.kind === 'credit'
        ? ['received', 'spend', 'payment']
        : ['spend', 'payment'];
  return learned && !base.includes(learned) ? [learned, ...base] : base;
}

/**
 * The learned-name key for a captured payee: the UPI id when the message has
 * one (abc@ybl stays abc@ybl whatever the prose), else the merchant text.
 */
export function smsMerchantKey(parsed: ParsedCardSms): string | null {
  const vpa = extractVpa(parsed.redactedBody);
  if (vpa) return `vpa:${vpa.toLowerCase()}`;
  const name = (parsed.merchant || '').trim().toLowerCase();
  return name ? `merchant:${name}` : null;
}

/** Replace the parser's payee name with the user's earlier rename. */
export function applySmsMerchantHint(
  parsed: ParsedCardSms,
  hints: Record<string, string>,
): ParsedCardSms {
  const key = smsMerchantKey(parsed);
  const name = key ? hints[key] : undefined;
  return name && name !== parsed.merchant ? { ...parsed, merchant: name } : parsed;
}

/** A short label for a type. */
export function sheetKindLabel(kind: SheetKind): string {
  switch (kind) {
    case 'balance': return 'Balance';
    case 'received': return 'Received';
    case 'payment': return 'Payment';
    default: return 'Spend';
  }
}
