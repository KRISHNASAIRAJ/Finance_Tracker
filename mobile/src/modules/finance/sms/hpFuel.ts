/**
 * hpFuel — an HP Pay / HPCL payment from a bank SMS is a fuel purchase.
 *
 * The SMS carries only the amount: no litres, no odometer. The amount is
 * kept, the entry is held for review, and the fuel form derives the litres
 * from the last recorded price/litre for the vehicle (editable).
 */
import type { ParsedCardSms } from './cardSms';

const HP_FUEL =
  /\bHP\s*PAY\b|\bHPCL\b|HP\s*Petroleum|Hindustan\s*Petroleum/i;

/** True for a spend that went to HP Pay / HPCL. */
export function isHpPayFuelPayment(parsed: ParsedCardSms): boolean {
  if (parsed.kind !== 'spend' || !parsed.amountPaise) return false;
  return HP_FUEL.test(
    [parsed.merchant ?? '', parsed.sender, parsed.redactedBody].join(' '),
  );
}

/** Litres for an amount at a price (both paise), rounded to 2 decimals. */
export function litresForAmount(amountPaise: number, pricePerLiterPaise: number): number {
  if (!(amountPaise > 0) || !(pricePerLiterPaise > 0)) return 0;
  return Math.round((amountPaise / pricePerLiterPaise) * 100) / 100;
}
