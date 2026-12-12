/**
 * ipoStrategyRulebook — the personal IPO apply rule, in one place.
 *
 * Mainboard only, always on the LAST day, and only after seeing the final
 * numbers: apply when GMP is above 10% AND QIB subscription is above 30×,
 * judged on the last day after 3 PM. The rulebook is shown from the small
 * icon on the IPO tracker (never expanded by default).
 *
 * Saved in docs/ipo-strategy.md as well as here.
 */
import type { Ipo } from '../../services/ipoFeed';
import type { IpoMarket } from '../../services/ipoMarket';

/** Apply only above these thresholds. */
export const GMP_MIN_PCT = 10;
export const QIB_MIN_TIMES = 30;
/** Judgement starts after 2 PM IST on the closing day… */
export const JUDGE_AFTER_HOUR_IST = 14;
/** …but the numbers are final only after 3 PM IST. */
export const FINAL_AFTER_HOUR_IST = 15;
/** The nudge is armed at 2:55 PM IST on the closing day. */
export const REMINDER_HOUR = 14;
export const REMINDER_MINUTE = 55;

export const RULEBOOK = {
  title: 'My IPO rule',
  summary: 'Mainboard only · last day · GMP > 10% and QIB > 30× after 3 PM → apply, else skip.',
  sections: [
    {
      heading: 'WHEN',
      lines: [
        'Wait for the LAST day of the issue — never apply before it.',
        'Start judging after 2 PM on the last day.',
        'Use only the numbers from after 3 PM (they are final by then).',
      ],
    },
    {
      heading: 'THE RULE',
      lines: [
        `Apply only if GMP is above ${GMP_MIN_PCT}% AND QIB subscription is above ${QIB_MIN_TIMES}×.`,
        'If either one is below the threshold, do not apply.',
        'One lot per application, always.',
      ],
    },
    {
      heading: 'SCOPE',
      lines: ['Mainboard IPOs only. SME issues are never judged or applied.'],
    },
  ],
} as const;

export interface IstClock {
  day: string;
  hour: number;
  minute: number;
}

/** Wall clock in IST (Asia/Kolkata), independent of the device timezone. */
export function istClock(now: Date): IstClock {
  const ist = new Date(now.getTime() + 5.5 * 3600000);
  return {
    day: ist.toISOString().slice(0, 10),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
  };
}

export type StrategyLevel = 'none' | 'wait' | 'prelim' | 'apply' | 'skip';

export interface StrategyVerdict {
  level: StrategyLevel;
  /** Compact chip for the IPO card; null hides it. */
  chip: string | null;
  /** One-line explanation under the chip / in the detail sheet. */
  detail: string;
}

const NONE: StrategyVerdict = { level: 'none', chip: null, detail: '' };

/**
 * Apply the rule to one IPO at a moment in time.
 * - only on the closing day (mainboard only)
 * - before 2 PM: WAIT
 * - 2–3 PM: preliminary read (ON TRACK / BELOW)
 * - after 3 PM: APPLY or SKIP on the final numbers
 */
export function ipoStrategyVerdict(
  ipo: Ipo,
  market: IpoMarket | undefined,
  now: Date,
): StrategyVerdict {
  if (ipo.board !== 'Mainboard') return NONE;
  const clock = istClock(now);
  if (ipo.closeDate !== clock.day) return NONE;

  if (clock.hour < JUDGE_AFTER_HOUR_IST) {
    return {
      level: 'wait',
      chip: 'WAIT',
      detail: 'Last day. Judge after 2 PM, once QIB demand and the final GMP are visible.',
    };
  }

  const gmpPct = market?.gmpPct ?? null;
  const qib = market?.subscription?.qib ?? null;
  if (gmpPct === null || qib === null) {
    return {
      level: 'wait',
      chip: 'WAIT',
      detail: 'GMP or QIB is not loaded yet. Pull to refresh, then judge again.',
    };
  }

  const matches = gmpPct > GMP_MIN_PCT && qib > QIB_MIN_TIMES;
  const numbers = `GMP ${gmpPct}% · QIB ${qib}×`;

  if (clock.hour < FINAL_AFTER_HOUR_IST) {
    return {
      level: 'prelim',
      chip: matches ? 'ON TRACK' : 'BELOW RULE',
      detail: `${numbers} (preliminary). Confirm after 3 PM before applying.`,
    };
  }

  return matches
    ? {
        level: 'apply',
        chip: 'APPLY',
        detail: `${numbers} beats GMP > ${GMP_MIN_PCT}% and QIB > ${QIB_MIN_TIMES}×. Apply for 1 lot.`,
      }
    : {
        level: 'skip',
        chip: 'SKIP',
        detail: `${numbers} does not beat GMP > ${GMP_MIN_PCT}% and QIB > ${QIB_MIN_TIMES}×. Do not apply.`,
      };
}
