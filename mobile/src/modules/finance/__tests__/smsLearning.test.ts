/**
 * SMS type learning: one bank template keeps one key across amounts, dates
 * and ids, and a user correction becomes the suggested type next time.
 */
import { parseCardSms, type RawCardSms } from '../sms/cardSms';
import {
  autoSmsKind,
  learnedSmsKind,
  smsKindOptions,
  smsTemplateKey,
  suggestedSmsKind,
} from '../sms/smsLearning';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const AT = Date.parse('2026-12-14T10:13:00.000Z');
const raw = (body: string, id = 'm1'): RawCardSms => ({
  id,
  sender: 'AX-HDFCBK-S',
  body,
  receivedAt: AT,
  source: 'sms',
});

const CREDIT =
  'Credit Alert! Rs.2000.00 credited to HDFC Bank A/c XX0955 on 14-12-26 from VPA *k939@axl (UPI 783370382468).';
const CREDIT_2 =
  'Credit Alert! Rs.750.00 credited to HDFC Bank A/c XX0955 on 15-12-26 from VPA *abc@okhdfcbank (UPI 991122334455).';

describe('smsTemplateKey', () => {
  it('ignores amounts, dates, ids and the vpa so one template shares a key', () => {
    expect(smsTemplateKey(CREDIT)).toBe(smsTemplateKey(CREDIT_2));
  });

  it('separates different wording', () => {
    expect(smsTemplateKey(CREDIT)).not.toBe(
      smsTemplateKey('Rs.500 spent on your SBI Credit Card ending 4432 at AMAZONPAYINDIAPR on 13/12/26.'),
    );
  });
});

describe('learned type', () => {
  const parsed = parseCardSms(raw(CREDIT), NOW);

  it('defaults a credit alert to received', () => {
    expect(autoSmsKind(parsed)).toBe('received');
  });

  it('lets the user correction win and always offers that type', () => {
    const key = smsTemplateKey(parsed.redactedBody);
    const hints = { [key]: 'payment' as const };
    expect(learnedSmsKind(parsed, hints)).toBe('payment');
    expect(suggestedSmsKind(parsed, hints)).toBe('payment');
    expect(smsKindOptions(parsed, 'payment')).toContain('payment');
  });

  it('falls back to the parser when nothing was learned', () => {
    expect(learnedSmsKind(parsed, {})).toBeUndefined();
    expect(suggestedSmsKind(parsed, {})).toBe('received');
  });
});
