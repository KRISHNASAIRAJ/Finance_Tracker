jest.mock('../../../services/supabaseClient', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}));

import { mapScanToFormPatch } from '../receiptScan';

describe('mapScanToFormPatch', () => {
  it('maps a clean receipt scan into form fields', () => {
    const patch = mapScanToFormPatch({
      amountPaise: 2592,
      merchant: 'Kettle Lane',
      description: '2x Masala chai, 1x Rusk and butter',
      date: '2026-11-26',
      category: 'Food & Dining',
      paymentHint: 'card',
      confidence: 0.93,
      isReceipt: true,
    });
    expect(patch).not.toBeNull();
    expect(patch!.amount).toBe('25.92');
    expect(patch!.name).toBe('Kettle Lane');
    expect(patch!.notes).toBe('2x Masala chai, 1x Rusk and butter');
    expect(patch!.category).toBe('Food & Dining');
    expect(patch!.paymentMode).toBe('card');
    expect(patch!.confidence).toBeCloseTo(0.93);
    expect(patch!.date).not.toBeNull();
    expect(patch!.date!.getFullYear()).toBe(2026);
    expect(patch!.date!.getMonth()).toBe(10);
    expect(patch!.date!.getDate()).toBe(26);
  });

  it('formats whole rupees without decimals', () => {
    expect(mapScanToFormPatch({ amountPaise: 125000, merchant: 'Cafe' })!.amount).toBe('1250');
    expect(mapScanToFormPatch({ amountPaise: 125050, merchant: 'Cafe' })!.amount).toBe('1250.50');
    expect(mapScanToFormPatch({ amountPaise: 99, merchant: 'Cafe' })!.amount).toBe('0.99');
  });

  it('returns null when there is no trustworthy amount', () => {
    expect(mapScanToFormPatch(null)).toBeNull();
    expect(mapScanToFormPatch(undefined)).toBeNull();
    expect(mapScanToFormPatch({ amountPaise: 0 })).toBeNull();
    expect(mapScanToFormPatch({ amountPaise: -500 })).toBeNull();
    expect(mapScanToFormPatch({ amountPaise: 'abc' })).toBeNull();
    expect(mapScanToFormPatch({ amountPaise: 1_000_000_000 })).toBeNull();
    expect(mapScanToFormPatch({})).toBeNull();
  });

  it('falls back to auto-detected category for unknown category names', () => {
    const patch = mapScanToFormPatch({
      amountPaise: 45000,
      merchant: 'Indian Oil Petrol Pump',
      description: 'Fuel refill',
      category: 'Not A Real Category',
    });
    expect(patch!.category).toBe('Fuel');
  });

  it('uses the known category when provided', () => {
    const patch = mapScanToFormPatch({
      amountPaise: 45000,
      merchant: 'Some Shop',
      category: 'Grocery',
    });
    expect(patch!.category).toBe('Grocery');
  });

  it('drops implausible or malformed dates', () => {
    const base = { amountPaise: 10000, merchant: 'Cafe' };
    expect(mapScanToFormPatch({ ...base, date: '26-11-2026' })!.date).toBeNull();
    expect(mapScanToFormPatch({ ...base, date: '2026-13-40' })!.date).toBeNull();
    expect(mapScanToFormPatch({ ...base, date: '1990-01-01' })!.date).toBeNull();
    expect(mapScanToFormPatch({ ...base, date: '2999-01-01' })!.date).toBeNull();
    expect(mapScanToFormPatch({ ...base, date: null })!.date).toBeNull();
  });

  it('only passes through upi/card payment hints', () => {
    const base = { amountPaise: 10000, merchant: 'Cafe' };
    expect(mapScanToFormPatch({ ...base, paymentHint: 'upi' })!.paymentMode).toBe('upi');
    expect(mapScanToFormPatch({ ...base, paymentHint: 'CARD' })!.paymentMode).toBe('card');
    expect(mapScanToFormPatch({ ...base, paymentHint: 'cash' })!.paymentMode).toBeNull();
    expect(mapScanToFormPatch({ ...base, paymentHint: 'bitcoin' })!.paymentMode).toBeNull();
  });

  it('scrubs long digit runs (card numbers) from merchant and description', () => {
    const patch = mapScanToFormPatch({
      amountPaise: 10000,
      merchant: 'Shop 4111111111111111',
      description: 'Paid via card 4111 1111 1111 1111 thanks',
    });
    expect(patch!.name).not.toContain('4111');
    expect(patch!.notes).not.toContain('4111');
  });

  it('falls back to description as the name when merchant is empty', () => {
    const patch = mapScanToFormPatch({
      amountPaise: 10000,
      merchant: '',
      description: 'Team lunch at the canteen',
    });
    expect(patch!.name).toBe('Team lunch at the canteen');
    expect(patch!.notes).toBe('');
  });

  it('clamps confidence into 0..1 and defaults sensibly', () => {
    const base = { amountPaise: 10000, merchant: 'Cafe' };
    expect(mapScanToFormPatch({ ...base, confidence: 1.7 })!.confidence).toBe(1);
    expect(mapScanToFormPatch({ ...base, confidence: -0.2 })!.confidence).toBe(0);
    expect(mapScanToFormPatch(base)!.confidence).toBe(0.5);
  });
});
