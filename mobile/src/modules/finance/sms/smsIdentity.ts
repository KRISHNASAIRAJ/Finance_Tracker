/**
 * smsIdentity — a stable identity for one captured message.
 *
 * The cloud dedupe ledger keys on this: the same message recovered after an
 * APK update or a reinstall must never be applied (deducted) a second time.
 * Content-based, so it survives a wiped local store:
 *  - an explicit bank/UPI reference is the identity (three identical payments
 *    carry three different refs and stay three events),
 *  - otherwise sender + exact timestamp + a hash of the redacted body.
 */
import type { ParsedCardSms } from './cardSms';

/** FNV-1a, 32-bit: short, stable, collision-resistant enough for a tag. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export function smsIdentity(
  parsed: Pick<ParsedCardSms, 'refId' | 'sender' | 'receivedAt' | 'redactedBody'>,
): string {
  if (parsed.refId) {
    // Separators are noise: the bank masks its own ref differently in each
    // message ("Q…2491" vs "Q•••2491"), the alphanumerics are the identity.
    const ref = parsed.refId.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (ref) return `ref:${ref}`;
  }
  return `msg:${parsed.sender.trim().toLowerCase()}|${parsed.receivedAt}|${hashText(parsed.redactedBody)}`;
}
