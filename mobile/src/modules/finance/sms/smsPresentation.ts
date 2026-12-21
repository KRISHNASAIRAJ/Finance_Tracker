/**
 * Small presentation helpers shared by the SMS inbox and its history screen.
 * Pure formatting: no state, no side effects.
 */
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import type { SmsInboxEntry } from '../store';

export const formatPaise = (paise: number | null): string =>
  paise == null ? '' : `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const formatWhen = (ms: number): string =>
  new Date(ms).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit',
  });

export const kindIcon = (entry: SmsInboxEntry): keyof typeof Ionicons.glyphMap => {
  switch (entry.parsed.kind) {
    case 'payment': return 'arrow-down-circle-outline';
    case 'otp': return 'key-outline';
    case 'statement': return 'document-text-outline';
    case 'declined': return 'close-circle-outline';
    case 'balance': return 'wallet-outline';
    default: return 'card-outline';
  }
};

export const kindColor = (entry: SmsInboxEntry): string => {
  switch (entry.parsed.kind) {
    case 'payment': return mc.mint;
    case 'otp': return mc.amber;
    case 'statement': return mc.violet;
    case 'declined': return mc.red;
    case 'balance': return mc.sky;
    default: return mc.sky;
  }
};

/**
 * The row headline. A balance alert is about the bank account, not a
 * merchant, so the sender/issuer and the masked A/c number are shown.
 */
export const entryTitle = (entry: SmsInboxEntry): string => {
  const p = entry.parsed;
  if (p.kind === 'balance') {
    return `${p.issuer ?? 'Bank'}${p.accountLast4 ? ` •••• ${p.accountLast4}` : ''}`;
  }
  return p.merchant ?? p.issuer ?? 'Bank message';
};
