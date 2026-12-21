import { isHpPayFuelPayment, litresForAmount } from '../sms/hpFuel';
import { parseCardSms, type ParsedCardSms } from '../sms/cardSms';

function parsed(overrides: Partial<ParsedCardSms> = {}): ParsedCardSms {
  return {
    id: 'p1',
    source: 'sms',
    sender: 'AX-HDFCBK-S',
    receivedAt: Date.parse('2026-12-17T08:00:00+05:30'),
    issuer: 'HDFC Bank',
    bankKey: 'hdfc',
    cardLast4: '1060',
    accountLast4: null,
    kind: 'spend',
    amountPaise: 45400,
    merchant: 'HPCL KONDAPUR',
    eventDate: '2026-12-17',
    refId: null,
    availableLimitPaise: null,
    availableBalancePaise: null,
    billAmountPaise: null,
    minimumDuePaise: null,
    dueDate: null,
    isOtp: false,
    confidence: 'high',
    redactedBody: 'Rs 454.00 spent on HPCL KONDAPUR',
    ...overrides,
  };
}

describe('HP Pay fuel detection', () => {
  it('recognises HPCL / HP Pay spends', () => {
    expect(isHpPayFuelPayment(parsed())).toBe(true);
    expect(isHpPayFuelPayment(parsed({ merchant: 'HP Pay', redactedBody: 'paid to HP Pay' }))).toBe(true);
    expect(isHpPayFuelPayment(parsed({ merchant: 'HPCL MOINABAD', redactedBody: 'HPCL MOINABAD' }))).toBe(true);
  });

  it('recognises the HP Pay petrol purchase message', () => {
    // Reported: never detected as a fuel purchase (the native bank filter
    // dropped it before parsing). The parse side must treat it as one.
    const p = parseCardSms({
      id: 'hp-1',
      sender: 'HP-PAY',
      body: 'Transaction of Rs.290.20 for purchase of Petrol is successful . Regards, HP PAY Team',
      receivedAt: Date.parse('2026-12-20T09:00:00+05:30'),
      source: 'sms',
    });
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(29020);
    expect(isHpPayFuelPayment(p)).toBe(true);
  });

  it('ignores other spends, credits and OTPs', () => {
    expect(isHpPayFuelPayment(parsed({ merchant: 'Swiggy', redactedBody: 'paid to Swiggy' }))).toBe(false);
    expect(isHpPayFuelPayment(parsed({ kind: 'credit' }))).toBe(false);
    expect(isHpPayFuelPayment(parsed({ kind: 'otp', isOtp: true }))).toBe(false);
    expect(isHpPayFuelPayment(parsed({ amountPaise: null }))).toBe(false);
  });

  it('derives litres from the amount and the last rate', () => {
    // ₹454.00 at ₹115.62/L
    expect(litresForAmount(45400, 11562)).toBe(3.93);
    expect(litresForAmount(6600, 0)).toBe(0);
    expect(litresForAmount(0, 11562)).toBe(0);
  });
});
