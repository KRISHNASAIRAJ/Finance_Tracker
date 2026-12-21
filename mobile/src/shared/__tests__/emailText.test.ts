/**
 * Tests for the Gmail capture redaction (supabase functions _shared).
 * The module is pure TS so the mobile Jest setup can exercise it directly.
 */
import { htmlToText, isOtpText, redactEmail, safeEmailText } from '../../../../supabase/functions/_shared/emailText';

describe('emailText', () => {
  it('reduces HTML to text without tags or links', () => {
    const text = htmlToText(
      '<html><head><style>.x{}</style></head><body><p>Rs 500 debited</p><a href="https://track.example/abc">Click</a><br>Thanks</body></html>',
    );
    expect(text).toContain('Rs 500 debited');
    expect(text).not.toMatch(/<[^>]+>/);
    expect(text).not.toContain('https://');
    expect(text).not.toContain('.x{}');
  });

  it('detects OTP mail before anything else', () => {
    expect(isOtpText('Your OTP is 123456 for HDFC Bank card')).toBe(true);
    expect(isOtpText('One-time password: 998877. Do not share.')).toBe(true);
    expect(isOtpText('Rs 500 debited from your account')).toBe(false);
  });

  it('drops an OTP mail entirely', () => {
    expect(safeEmailText('Your one-time password', '<p>123456 is your OTP. Valid 10 mins.</p>')).toBeNull();
  });

  it('masks card numbers, keeping only the last four', () => {
    const out = redactEmail('Card 4111 1111 1111 1234 was charged INR 499.00');
    expect(out).toContain('•••• 1234');
    expect(out).not.toContain('4111');
  });

  it('masks CVV, PIN and expiry', () => {
    const out = redactEmail('CVV 123, PIN 4321, expiry 09/28');
    expect(out).not.toContain('123');
    expect(out).not.toContain('4321');
    expect(out).not.toContain('09/28');
  });

  it('keeps an ordinary transaction mail as redacted text', () => {
    const safe = safeEmailText(
      'Transaction alert',
      '<p>Rs.1,250.00 debited on your HDFC Bank Credit Card ending 1060 at SWIGGY on 17-12-26.</p>',
    );
    expect(safe).not.toBeNull();
    expect(safe!.text).toContain('1,250.00');
    expect(safe!.text).toContain('1060');
  });
});
