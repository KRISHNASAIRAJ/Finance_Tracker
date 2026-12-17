/**
 * routineUtils — Routine Essentials: reminder states/groups, share text,
 * link + price handling, repeat cycle, and the mark-purchased roll-forward.
 */
import {
  buildRoutineShareText,
  canMarkPurchased,
  daysUntil,
  formatRoutinePrice,
  isValidWebLink,
  normalizeLink,
  parsePriceToPaise,
  purchasedPatch,
  reminderInfo,
  repeatLabel,
  routineGroup,
  type RoutineEssentialItem,
} from '../routineUtils';

const TODAY = new Date(2026, 11, 5); // 5 Dec 2026 (matches the design prototype)

function item(overrides: Partial<RoutineEssentialItem> = {}): RoutineEssentialItem {
  return {
    id: 'r1',
    name: 'Shampoo',
    category: 'Personal Care',
    brand: 'Clinic Plus (250 ml)',
    price: 34900,
    link: 'https://example.com/product',
    reminderDate: '2027-01-12',
    reminderTime: '09:00',
    repeatDays: 30,
    notes: 'Preferred seller and variant',
    status: 'Using',
    lastPurchasedDate: '2026-11-12',
    createdAt: '2026-11-12T00:00:00.000Z',
    updatedAt: '2026-11-12T00:00:00.000Z',
    ...overrides,
  };
}

describe('reminderInfo', () => {
  it('labels overdue, today, tomorrow, this week, later and none', () => {
    expect(reminderInfo(item({ reminderDate: '2026-12-03' }), TODAY)).toEqual({
      days: -2,
      kind: 'overdue',
      label: 'Overdue 2d',
    });
    expect(reminderInfo(item({ reminderDate: '2026-12-05' }), TODAY).label).toBe('Today');
    expect(reminderInfo(item({ reminderDate: '2026-12-06' }), TODAY).label).toBe('Tomorrow');
    expect(reminderInfo(item({ reminderDate: '2026-12-09' }), TODAY).label).toBe('In 4 days');
    expect(reminderInfo(item({ reminderDate: '2027-01-12' }), TODAY)).toEqual({
      days: 38,
      kind: 'later',
      label: '12 Jan',
    });
    expect(reminderInfo(item({ reminderDate: null }), TODAY).kind).toBe('none');
  });

  it('groups items like the design sections', () => {
    expect(routineGroup(item({ reminderDate: '2026-12-01' }), TODAY)).toBe('overdue');
    expect(routineGroup(item({ reminderDate: '2026-12-05' }), TODAY)).toBe('week');
    expect(routineGroup(item({ reminderDate: '2026-12-20' }), TODAY)).toBe('using');
    expect(routineGroup(item({ reminderDate: null }), TODAY)).toBe('none');
  });

  it('computes day differences on local calendar days', () => {
    expect(daysUntil('2026-12-05', TODAY)).toBe(0);
    expect(daysUntil('2026-12-04', TODAY)).toBe(-1);
    expect(daysUntil('not-a-date', TODAY)).toBeNull();
  });
});

describe('canMarkPurchased', () => {
  it('hides it for Finished and for Using items not due within a week', () => {
    expect(canMarkPurchased(item({ status: 'Finished' }), TODAY)).toBe(false);
    expect(canMarkPurchased(item({ status: 'Using', reminderDate: '2027-01-12' }), TODAY)).toBe(false);
    expect(canMarkPurchased(item({ status: 'Using', reminderDate: '2026-12-20' }), TODAY)).toBe(false);
    expect(canMarkPurchased(item({ status: 'Using', reminderDate: '2026-12-09' }), TODAY)).toBe(true);
    expect(canMarkPurchased(item({ status: 'Low stock', reminderDate: '2027-01-12' }), TODAY)).toBe(true);
    expect(canMarkPurchased(item({ status: 'Need to buy', reminderDate: null }), TODAY)).toBe(true);
  });

  it('stays available for a Using item with no reminder', () => {
    // Regression: days === null used to hide the action forever.
    expect(canMarkPurchased(item({ status: 'Using', reminderDate: null }), TODAY)).toBe(true);
  });
});

describe('share text', () => {
  it('includes every filled field in the design format', () => {
    expect(buildRoutineShareText(item())).toBe(
      [
        'Shampoo — Clinic Plus (250 ml)',
        'Price: ₹349',
        'Status: Using',
        'Reminder: 12 Jan 2027',
        'Buy: https://example.com/product',
        'Notes: Preferred seller and variant',
      ].join('\n')
    );
  });

  it('skips empty fields', () => {
    const text = buildRoutineShareText(
      item({ brand: '', price: 0, link: '', reminderDate: null, notes: '', status: 'Finished' })
    );
    expect(text).toBe('Shampoo\nStatus: Finished');
  });
});

describe('links and prices', () => {
  it('normalizes bare domains and validates web links', () => {
    expect(normalizeLink('amazon.in/product')).toBe('https://amazon.in/product');
    expect(normalizeLink('  https://example.com/x ')).toBe('https://example.com/x');
    expect(normalizeLink('')).toBe('');
    expect(isValidWebLink('example.com')).toBe(true);
    expect(isValidWebLink('https://example.com/p')).toBe(true);
    expect(isValidWebLink('not a link')).toBe(false);
    expect(isValidWebLink('')).toBe(true);
  });

  it('formats paise and parses rupees input', () => {
    expect(formatRoutinePrice(0)).toBe('');
    expect(formatRoutinePrice(34900)).toBe('₹349');
    expect(formatRoutinePrice(129900)).toBe('₹1,299');
    expect(formatRoutinePrice(49950)).toBe('₹499.50');
    expect(parsePriceToPaise('349')).toBe(34900);
    expect(parsePriceToPaise('1,299')).toBe(129900);
    expect(parsePriceToPaise('')).toBe(0);
    expect(parsePriceToPaise('abc')).toBe(0);
  });
});

describe('repeat cycle + mark purchased', () => {
  it('labels presets and custom cycles', () => {
    expect(repeatLabel(0)).toBe('None');
    expect(repeatLabel(30)).toBe('Monthly');
    expect(repeatLabel(45)).toBe('Every 45 days');
    expect(repeatLabel(60)).toBe('Every 60 days');
    expect(repeatLabel(21)).toBe('Every 21 days');
  });

  it('rolls the reminder forward by the cycle and sets Using/today', () => {
    const patch = purchasedPatch(item({ status: 'Low stock', repeatDays: 45 }), TODAY);
    expect(patch.status).toBe('Using');
    expect(patch.lastPurchasedDate).toBe('2026-12-05');
    expect(patch.reminderDate).toBe('2027-01-19');
  });

  it('clears the reminder when there is no repeat cycle', () => {
    const patch = purchasedPatch(item({ repeatDays: 0 }), TODAY);
    expect(patch.reminderDate).toBeNull();
    expect(patch.lastPurchasedDate).toBe('2026-12-05');
  });
});
