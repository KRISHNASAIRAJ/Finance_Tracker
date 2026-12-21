import { istInstant, nextDay, planIpoReminders } from '../reminders';
import type { Ipo } from '../../../services/ipoFeed';
import type { IpoMarket } from '../../../services/ipoMarket';
import type { IpoDecision } from '../store';

const IPO: Ipo = {
  id: 'acmeindustries',
  name: 'Acme Industries Limited',
  board: 'Mainboard',
  exchanges: ['NSE'],
  symbol: 'ACME',
  priceBand: '₹100–110',
  lotSize: 135,
  minInvestmentPaise: 1485000,
  openDate: '2026-12-08',
  closeDate: '2026-12-10',
  allotmentDate: '2026-12-11',
  listingDate: '2026-12-15',
  rhpUrl: null,
};

function decision(status: IpoDecision['status']): IpoDecision {
  return {
    id: 'row1',
    ipoId: IPO.id,
    name: IPO.name,
    status,
    appliedAt: null,
    openDate: IPO.openDate,
    closeDate: IPO.closeDate,
    allotmentDate: IPO.allotmentDate,
    priceBand: IPO.priceBand,
    lotSize: IPO.lotSize,
    minInvestmentPaise: IPO.minInvestmentPaise,
    updatedAt: '2026-12-07T00:00:00.000Z',
  };
}

function market(gmpPct: number | null, qib: number | null): IpoMarket {
  return {
    gmp: null,
    gmpPct,
    gmpUpdatedAt: null,
    subscription:
      qib === null
        ? null
        : { total: null, qib, nii: null, shni: null, bhni: null, retail: null, asOf: null },
  };
}

const strategyBody = (m?: IpoMarket | null) =>
  planIpoReminders(IPO, undefined, istInstant('2026-12-07', 12), m).find((p) =>
    p.key.endsWith('close_255')
  )?.body;

describe('planIpoReminders', () => {
  it('arms opening day 9 AM and last day 8 AM / 1 PM / 2:55 PM when undecided', () => {
    const now = istInstant('2026-12-07', 12);
    const plans = planIpoReminders(IPO, undefined, now);
    expect(plans.map((p) => p.key)).toEqual([
      'ipo_acmeindustries_open',
      'ipo_acmeindustries_close_am',
      'ipo_acmeindustries_close_pm',
      'ipo_acmeindustries_close_255',
    ]);
    // 9:00 IST = 03:30Z, 8:00 = 02:30Z, 13:00 = 07:30Z, 14:55 = 09:25Z
    expect(plans[0].at.toISOString()).toBe('2026-12-08T03:30:00.000Z');
    expect(plans[1].at.toISOString()).toBe('2026-12-10T02:30:00.000Z');
    expect(plans[2].at.toISOString()).toBe('2026-12-10T07:30:00.000Z');
    expect(plans[3].at.toISOString()).toBe('2026-12-10T09:25:00.000Z');
    expect(plans[0].body).toContain('1 lot ₹14,850');
  });

  it('strategy nudge shows the GMP and QIB figures with the verdict', () => {
    expect(strategyBody(market(14.2, 48.6))).toBe('GMP 14.2% · QIB 48.6× · You can apply');
    expect(strategyBody(market(6.8, 12.4))).toBe(
      'GMP 6.8% · QIB 12.4× · Conditions not met. Please review and apply.'
    );
    // The rule is strictly greater: exactly 10% / 30× does not qualify.
    expect(strategyBody(market(10, 30))).toContain('Conditions not met');
    // Half the data cannot confirm the rule.
    expect(strategyBody(market(18, null))).toBe(
      'GMP 18% · QIB not loaded · Conditions not met. Please review and apply.'
    );
    // Nothing cached yet.
    expect(strategyBody(undefined)).toBe('GMP & QIB not loaded · Please review and apply.');
    expect(strategyBody(market(null, null))).toBe('GMP & QIB not loaded · Please review and apply.');
  });

  it('skips reminders already in the past', () => {
    // Opening day 10 AM: the 9 AM nudge is gone, the last-day trio remains.
    const plans = planIpoReminders(IPO, undefined, istInstant('2026-12-08', 10));
    expect(plans.map((p) => p.key)).toEqual([
      'ipo_acmeindustries_close_am',
      'ipo_acmeindustries_close_pm',
      'ipo_acmeindustries_close_255',
    ]);
  });

  it('reminds at 1 AM the day after allotment once applied', () => {
    const plans = planIpoReminders(IPO, decision('applied'), istInstant('2026-12-08', 10));
    expect(plans).toHaveLength(1);
    expect(plans[0].key).toBe('ipo_acmeindustries_allot');
    // 2026-12-12 01:00 IST = 2026-12-11 19:30Z
    expect(plans[0].at.toISOString()).toBe('2026-12-11T19:30:00.000Z');
  });

  it('never reminds when not interested or already resolved', () => {
    const now = istInstant('2026-12-07', 12);
    expect(planIpoReminders(IPO, decision('not_interested'), now)).toEqual([]);
    expect(planIpoReminders(IPO, decision('allotted'), now)).toEqual([]);
    expect(planIpoReminders(IPO, decision('not_allotted'), now)).toEqual([]);
  });

  it('never reminds for SME issues', () => {
    const sme = { ...IPO, board: 'SME' } as unknown as Ipo;
    expect(planIpoReminders(sme, undefined, istInstant('2026-12-07', 12))).toEqual([]);
  });

  it('drops the allotment nudge when the allotment date is unknown', () => {
    const noAllotment = { ...IPO, allotmentDate: null };
    expect(planIpoReminders(noAllotment, decision('applied'), istInstant('2026-12-07', 12))).toEqual([]);
  });

  it('keeps stable keys when the feed extends the close date', () => {
    const extended = { ...IPO, closeDate: '2026-12-11' };
    const now = istInstant('2026-12-07', 12);
    const before = planIpoReminders(IPO, undefined, now).find((p) => p.key.endsWith('close_am'));
    const after = planIpoReminders(extended, undefined, now).find((p) => p.key.endsWith('close_am'));
    expect(after?.key).toBe(before?.key);
    expect(after?.at.getTime()).toBeGreaterThan(before?.at.getTime() ?? 0);
  });
});

describe('nextDay', () => {
  it('rolls over month ends', () => {
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
  });
});
