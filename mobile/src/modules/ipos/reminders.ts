/**
 * IPO reminder planner — pure functions, unit-tested.
 *
 * Rules (mainboard only, one lot per application):
 *  - no decision yet → opening day 9 AM, then last day 8 AM and 1 PM
 *  - applied         → 1 AM the day AFTER the allotment date (results are out)
 *  - not interested / allotted / not allotted → nothing
 * Past instants are skipped; keys are stable so re-arming never duplicates.
 */

import type { Ipo } from '../../services/ipoFeed';
import type { IpoDecision } from './store';
import { GMP_MIN_RUPEES, QIB_MIN_TIMES, REMINDER_HOUR, REMINDER_MINUTE } from './rulebook';

export interface IpoReminder {
  key: string;
  at: Date;
  title: string;
  body: string;
}

const IST_OFFSET_MS = 5.5 * 3600000;

/** Absolute instant for an IST calendar day + wall-clock time. */
export function istInstant(day: string, hour: number, minute = 0): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - IST_OFFSET_MS);
}

/** The next calendar day, YYYY-MM-DD. */
export function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function formatIpoDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (isNaN(date.getTime())) return day;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function formatIpoRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function planIpoReminders(
  ipo: Ipo,
  decision: IpoDecision | undefined,
  now: Date,
): IpoReminder[] {
  // Defensive: the feed already drops SME issues, and reminders must never
  // fire for one even if a stale cached entry slips through.
  if (ipo.board !== 'Mainboard') return [];

  const out: IpoReminder[] = [];
  const add = (day: string, hour: number, minute: number, kind: string, title: string, body: string) => {
    const at = istInstant(day, hour, minute);
    if (at.getTime() <= now.getTime()) return;
    out.push({ key: `ipo_${ipo.id}_${kind}`, at, title, body });
  };

  const lot = ipo.minInvestmentPaise !== null ? `1 lot ${formatIpoRupees(ipo.minInvestmentPaise)}` : '1 lot';
  const band = ipo.priceBand ? `${ipo.priceBand} · ` : '';

  if (!decision) {
    add(
      ipo.openDate, 9, 0, 'open',
      `IPO opens today: ${ipo.name}`,
      `${band}${lot} · closes ${formatIpoDay(ipo.closeDate)}. Applied? Mark it in Meridian.`,
    );
    add(
      ipo.closeDate, 8, 0, 'close_am',
      `IPO closes today: ${ipo.name}`,
      `Last day to apply · ${band}${lot} · bidding ends 5 PM.`,
    );
    add(
      ipo.closeDate, 13, 0, 'close_pm',
      `Final hours: ${ipo.name}`,
      `Bidding closes at 5 PM · ${band}${lot}.`,
    );
    // The strategy nudge: judge after 2 PM, apply only after the 3 PM numbers.
    add(
      ipo.closeDate, REMINDER_HOUR, REMINDER_MINUTE, 'close_255',
      `Last day · ${ipo.name}`,
      `Check GMP & QIB after 3 PM. Apply only if GMP > ₹${GMP_MIN_RUPEES} and QIB > ${QIB_MIN_TIMES}×.`,
    );
    return out;
  }

  if (decision.status === 'applied' && ipo.allotmentDate) {
    add(
      nextDay(ipo.allotmentDate), 1, 0, 'allot',
      `Allotment is out: ${ipo.name}`,
      'Check your broker / registrar, then mark Allotted or Not allotted in Meridian.',
    );
  }
  return out;
}
