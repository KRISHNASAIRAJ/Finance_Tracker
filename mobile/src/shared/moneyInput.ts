/**
 * moneyInput — sanitize money text fields.
 *
 * Indian-formatted amounts pasted into decimal fields ("1,250.50")
 * silently corrupt via parseFloat ("1,250.50" → 1). Every money
 * TextInput should run its onChangeText through sanitizeMoneyInput
 * (and carry maxLength={12}); saves then parse safely with parseFloat.
 */
export function sanitizeMoneyInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned.slice(0, 12);
  const head = cleaned.slice(0, firstDot + 1);
  const tail = cleaned.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return (head + tail).slice(0, 12);
}

/** "1,250.50" → 125050 paise; ""/invalid → 0. */
export function parseMoneyToPaise(text: string): number {
  const v = parseFloat(sanitizeMoneyInput(text));
  return Number.isFinite(v) ? Math.round(v * 100) : 0;
}
