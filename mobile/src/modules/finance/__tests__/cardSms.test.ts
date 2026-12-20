/**
 * cardSms tests — real Indian bank/card message formats.
 *
 * The security cases are the most important ones: an OTP code, CVV, PIN,
 * expiry or full card number must never survive parsing.
 */
import {
  parseCardSms,
  redactSensitive,
  isOtpMessage,
  smsFingerprint,
  extractVpa,
  type RawCardSms,
} from '../sms/cardSms';
import {
  isTransactionOtp,
  otpMatchesEvent,
  otpNeedsAnswer,
  OTP_ASK_AFTER_MS,
  type OtpQuestion,
} from '../sms/otpFollowUp';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const AT = Date.parse('2026-12-13T22:43:00.000Z');

const raw = (body: string, sender = 'AX-SBICRD-S', id = 'm1', receivedAt = AT): RawCardSms => ({
  id,
  sender,
  body,
  receivedAt,
  source: 'sms',
});

const SBI_SPEND =
  'Rs.522.00 spent on your SBI Credit Card ending 4432 at AMAZONPAYINDIAPR on 13/12/26. Trxn. not done by you? Report at https://sbicard.com/Dispute';
const SBI_PAYMENT =
  'We have received payment of Rs.5,000.00 via BBPS & the same has been credited to your SBI Credit Card. Your available limit is Rs.56,134.19.';
const HSBC_DEBIT =
  'HSBC: Thank you for using HSBC Debit Card XXXXX9207 for INR 883.00 on 13DEC at PAY*PAYTM .Your available bal is INR 0.00 .To report fraudulent transaction call 18002673456 (local) Or +914061268007 (overseas).';
const HDFC_OTP =
  '123456 is your OTP for HDFC Bank Credit Card ending 1060. Valid for 10 mins. Do not share.';

describe('cardSms — SBI Card', () => {
  it('parses a card spend', () => {
    const p = parseCardSms(raw(SBI_SPEND), NOW);
    expect(p.issuer).toBe('SBI Card');
    expect(p.bankKey).toBe('sbi_card');
    expect(p.cardLast4).toBe('4432');
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(52200);
    expect(p.merchant).toBe('AMAZONPAYINDIAPR');
    expect(p.eventDate).toBe('2026-12-13');
    expect(p.confidence).toBe('high');
  });

  it('parses a BBPS payment and the available limit', () => {
    const p = parseCardSms(raw(SBI_PAYMENT, 'AD-SBICRD-S'), NOW);
    expect(p.kind).toBe('payment');
    expect(p.amountPaise).toBe(500000);
    expect(p.availableLimitPaise).toBe(5613419);
    expect(p.cardLast4).toBeNull();
    // A payment without a card number is still confident (bank + amount).
    expect(p.confidence).toBe('high');
  });

  it('parses a declined transaction', () => {
    const p = parseCardSms(
      raw('Your transaction of Rs.1,000.00 on SBI Credit Card ending 4432 was declined due to insufficient limit.'),
      NOW,
    );
    expect(p.kind).toBe('declined');
  });
});

describe('cardSms — HSBC', () => {
  it('parses a debit-card spend with available balance', () => {
    const p = parseCardSms(raw(HSBC_DEBIT, 'JM-HSBCIN-S'), NOW);
    expect(p.issuer).toBe('HSBC');
    expect(p.cardLast4).toBe('9207');
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(88300);
    expect(p.merchant).toBe('PAY*PAYTM');
    expect(p.availableBalancePaise).toBe(0);
    expect(p.eventDate).toBe('2026-12-13');
  });
});

describe('cardSms — payee extraction', () => {
  it('keeps the payee and drops the RRN tail', () => {
    const p = parseCardSms(
      raw('INR 499.00 paid to Miso RRN 123456789012 using Slice Card ending 1234.', 'SLICE'),
      NOW,
    );
    expect(p.merchant).toBe('MISO');
    expect(p.cardLast4).toBe('1234');
  });

  it('never takes the card name for the payee', () => {
    const p = parseCardSms(
      raw('Slice Card: Rs.499 paid to MISO RRN 123456789012.', 'SLICE'),
      NOW,
    );
    expect(p.merchant).toBe('MISO');
  });

  it('never takes the bank support mailbox for the payee', () => {
    // Reported: every Slice message was named HELP@SLICE.BANK.IN (the "email
    // to help@slice.bank.in" line), and a rename of it leaked to all of them.
    const p = parseCardSms(
      raw(
        '₹30 spent on your credit card Hi PONNEBOINA, ₹30 spent on your slice credit card xx2804 via UPI. Transaction date 18-Dec-26 To Snackbite RRN 635268175291 Best, Team slice Digital safety tips To talk to us, drop an email to help@slice.bank.in @ slice small finance bank. All rights reserved.',
        'SLICE',
      ),
      NOW,
    );
    expect(p.merchant).toBe('SNACKBITE');
    expect(p.merchant).not.toMatch(/slice/i);
  });

  it('stops the payee at prose, not at the end of the message', () => {
    // Reported: the merchant read "ZEPTO WAS SUCCESSFUL HI KRISHNASAIRAJ".
    const p = parseCardSms(
      raw('Your payment of ₹304.0 to Zepto was successful Hi Krishnasairaj', 'AMAZONPAY'),
      NOW,
    );
    expect(p.merchant).toBe('ZEPTO');
  });

  it('reads an explicit merchant field', () => {
    const p = parseCardSms(raw('Rs.500.00 spent on your card. Merchant: Swiggy', 'AX-SBICRD-S'), NOW);
    expect(p.merchant).toBe('SWIGGY');
  });

  it('falls back to a VPA named anywhere in the message', () => {
    const p = parseCardSms(raw('Rs.100.00 debited. UPI: abc@ybl', 'AX-SBIBK-S'), NOW);
    expect(p.merchant).toBe('ABC@YBL');
    // The bank's own mailbox is never the payee.
    const q = parseCardSms(raw('Rs.100.00 debited. Queries: help@slice.bank.in', 'SLICE'), NOW);
    expect(q.merchant).toBeNull();
  });

  it('ignores support mailboxes when looking for a UPI id', () => {
    expect(extractVpa('For help, email to help@slice.bank.in')).toBeNull();
    expect(extractVpa('Amount paid to abc@ybl. Help: care@slice.bank.in')).toBe('abc@ybl');
  });
});

describe('cardSms — bank account balance', () => {
  const HDFC_BALANCE =
    'Available Bal in HDFC Bank A/c XX0955 as on yesterday:13-DEC-26 is INR 4,513.60. Cheques are subject to clearing.';

  it('parses an A/c balance alert as a balance, not a card spend', () => {
    const p = parseCardSms(raw(HDFC_BALANCE, 'HDFCBK'), NOW);
    expect(p.issuer).toBe('HDFC Bank');
    expect(p.accountLast4).toBe('0955');
    expect(p.cardLast4).toBeNull();
    expect(p.kind).toBe('balance');
    expect(p.availableBalancePaise).toBe(451360);
    expect(p.amountPaise).toBeNull();
    expect(p.merchant).toBeNull();
    expect(p.confidence).toBe('high');
  });

  it('keeps a full card number out of the account field', () => {
    const p = parseCardSms(
      raw('Your HDFC Bank Credit Card 4026 9412 3456 7890 has available limit INR 5,000.', 'HDFCBK'),
      NOW,
    );
    expect(p.accountLast4).toBeNull();
    expect(p.cardLast4).toBe('7890');
  });
});

describe('cardSms — OTP security', () => {
  it('detects an OTP and never keeps the code', () => {
    const p = parseCardSms(raw(HDFC_OTP, 'HDFCBK'), NOW);
    expect(p.isOtp).toBe(true);
    expect(p.kind).toBe('otp');
    expect(p.issuer).toBe('HDFC Bank');
    expect(p.cardLast4).toBe('1060');
    expect(p.redactedBody).not.toContain('123456');
    expect(JSON.stringify(p)).not.toContain('123456');
  });

  it('masks the full card number but keeps the last four', () => {
    const out = redactSensitive('Your card 4111 1111 1111 1111 was charged INR 250 at SHOP.');
    expect(out).not.toContain('4111 1111 1111 1111');
    expect(out).toContain('•••• 1111');
    expect(out).toContain('INR 250');
  });

  it('masks CVV, PIN and expiry', () => {
    const out = redactSensitive('CVV 123 and ATM PIN 4321, exp 12/27');
    expect(out).not.toMatch(/\b123\b/);
    expect(out).not.toMatch(/\b4321\b/);
    expect(out).not.toContain('12/27');
  });

  it('does not treat a plain transaction message as an OTP', () => {
    expect(isOtpMessage(SBI_SPEND)).toBe(false);
  });

  it('still recognises an OTP after the native layer masked the code', () => {
    // This is what crosses the bridge: the code is already gone.
    const p = parseCardSms(
      raw('•••••• is your OTP for HDFC Bank Credit Card ending 1060. Do not share.', 'HDFCBK'),
      NOW,
    );
    expect(p.isOtp).toBe(true);
    expect(p.kind).toBe('otp');
    expect(p.cardLast4).toBe('1060');
    expect(p.redactedBody).not.toMatch(/\b\d{6}\b/);
  });
});

describe('cardSms — statement', () => {
  it('parses total due, minimum due and the due date', () => {
    const p = parseCardSms(
      raw(
        'Your HDFC Bank Credit Card statement: Total Amount Due Rs.12,345.67, Minimum Due Rs.617.00, Payment Due Date 05/01/27.',
        'HDFCBK',
      ),
      NOW,
    );
    expect(p.kind).toBe('statement');
    expect(p.billAmountPaise).toBe(1234567);
    expect(p.minimumDuePaise).toBe(61700);
    expect(p.dueDate).toBe('2027-01-05');
  });
});

describe('cardSms — bill payment reminder', () => {
  it('reads a due-today reminder as a bill, not a payment, with no merchant', () => {
    const p = parseCardSms(
      raw(
        'POP UPI ⚠️ Reminder: Your SBI credit card bill payment for XXXX-4432 is due TODAY ⚠️ Due amount: ₹30110 Pay on time to avoid late charges. 😊 Reply STOP to unsubscribe',
        'com.whatsapp',
        'n1',
        Date.parse('2026-12-15T03:40:00.000Z'),
      ),
      new Date('2026-12-15T09:40:00+05:30'),
    );
    expect(p.kind).toBe('statement');
    expect(p.merchant).toBeNull();
    expect(p.cardLast4).toBe('4432');
    expect(p.billAmountPaise).toBe(3011000);
    expect(p.dueDate).toBe('2026-12-15');
  });
});

describe('cardSms — payee and amount edges', () => {
  it('keeps the full UPI id as the payee', () => {
    const p = parseCardSms(
      raw('Rs.20.00 spent on your SBI Credit Card ending 4432 at abc@ybl on 15/12/26.'),
      NOW,
    );
    expect(p.kind).toBe('spend');
    expect(p.merchant).toBe('ABC@YBL');
  });

  it('reads an amount written before the currency unit', () => {
    const p = parseCardSms(
      raw('Your SBI Credit Card 4432 was debited for 500.00 INR on 13/12/26.'),
      NOW,
    );
    expect(p.amountPaise).toBe(50000);
  });

  it('treats a Dr-suffixed amount as a spend', () => {
    const p = parseCardSms(
      raw('Rs 500.00 Dr on your SBI Credit Card ending 4432.'),
      NOW,
    );
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(50000);
  });

  it('counts an EMI debit as a spend', () => {
    const p = parseCardSms(
      raw('EMI of Rs.1,200.00 debited to your SBI Credit Card ending 4432.'),
      NOW,
    );
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(120000);
  });

  it('never reports the bank itself as the merchant', () => {
    // Regression: "credited to your SBI Card" became the merchant text.
    const p = parseCardSms(
      raw('We have received payment of Rs.500.00 via BBPS & the same has been credited to your SBI Card.'),
      NOW,
    );
    expect(p.merchant).toBeNull();
    const q = parseCardSms(
      raw('Bill payment of INR 500.00 for SBI Card and ref no. Q1232491 was received on Axis Bank.'),
      NOW,
    );
    expect(q.merchant).toBeNull();
  });
});

describe('cardSms — reference identity', () => {
  it('extracts the UPI reference number', () => {
    const p = parseCardSms(
      raw(
        'Credit Alert! Rs.2000.00 credited to HDFC Bank A/c XX0955 on 14-12-26 from VPA *k939@axl (UPI 783370382468).',
        'AX-HDFCBK-S',
      ),
      NOW,
    );
    expect(p.refId).toBe('783370382468');
  });

  it('does not mistake a phone-number VPA for a reference', () => {
    const p = parseCardSms(
      raw('Rs.500 credited to your account from 9876543210@ybl.', 'AX-HDFCBK-S'),
      NOW,
    );
    expect(p.refId).toBeNull();
  });
});

describe('cardSms — dedupe', () => {
  it('gives the same fingerprint to the SMS and the notification copy', () => {
    const a = parseCardSms(raw(SBI_SPEND, 'AX-SBICRD-S', 'a', AT), NOW);
    const b = parseCardSms(
      { ...raw(SBI_SPEND, 'com.sbi.card', 'b', AT + 45_000), source: 'notification' },
      NOW,
    );
    expect(smsFingerprint(a)).toBe(smsFingerprint(b));
  });
});

describe('otpFollowUp', () => {
  const otp = parseCardSms(
    raw('123456 is your OTP for a transaction of Rs.500 on SBI Credit Card ending 4432. Do not share.', 'AX-SBICRD-S', 'otp1', AT),
    NOW,
  );
  const spend = parseCardSms(raw(SBI_SPEND, 'AX-SBICRD-S', 'txn1', AT + 5 * 60_000), NOW);
  const loginOtp = parseCardSms(
    raw('987654 is your OTP for login to SBI Card account. Do not share.', 'AX-SBICRD-S', 'otp2', AT),
    NOW,
  );

  it('only asks about transaction OTPs', () => {
    expect(isTransactionOtp(otp)).toBe(true);
    expect(isTransactionOtp(loginOtp)).toBe(false);
  });

  it('matches a later transaction alert on the same bank and card', () => {
    expect(otpMatchesEvent(otp, spend)).toBe(true);
  });

  it('does not match a transaction outside the window', () => {
    const late = parseCardSms(raw(SBI_SPEND, 'AX-SBICRD-S', 'txn2', AT + 40 * 60_000), NOW);
    expect(otpMatchesEvent(otp, late)).toBe(false);
  });

  it('asks only after the wait window and only when nothing arrived', () => {
    expect(otpNeedsAnswer(otp, [otp], AT + 60_000)).toBe(false);
    expect(otpNeedsAnswer(otp, [otp], AT + OTP_ASK_AFTER_MS + 60_000)).toBe(true);
    expect(otpNeedsAnswer(otp, [otp, spend], AT + OTP_ASK_AFTER_MS + 60_000)).toBe(false);
  });

  it('builds a question carrying no message body', () => {
    const q: OtpQuestion = {
      id: otp.id, issuer: otp.issuer, bankKey: otp.bankKey,
      cardLast4: otp.cardLast4, at: otp.receivedAt, status: 'open',
    };
    expect(JSON.stringify(q)).not.toContain('123456');
    expect(q.cardLast4).toBe('4432');
  });
});

describe('cardSms — HP Pay wallet recharge', () => {
  const HP_RECHARGE =
    'Your Wallet Recharge through UPI via Online Bank Payment Gateway bearing Order ID 232080511, initiated on 17/12/2026 at 07:52 PM was successful and your Wallet Account has been recharged with Rs. 50.00.Your current HP PAY balance is Rs. 323.40. Regards, HP PAY Team';

  it('reads the wallet balance, not the recharge amount', () => {
    const p = parseCardSms(raw(HP_RECHARGE, 'HPCL'), NOW);
    expect(p.issuer).toBe('HP Pay');
    expect(p.kind).toBe('balance');
    expect(p.availableBalancePaise).toBe(32340);
  });

  it('counts only the Amazon Pay gift-card balance', () => {
    const body =
      'You have added ₹40.00 successfully to your Amazon Pay Balance Order Date 17 December 2026 Updated Amazon Pay Balance ₹914.73 Wallet ₹0.00 Gift Cards ₹814.73 Vouchers ₹100.00';
    const p = parseCardSms(raw(body, 'Amazon Pay India <noreply@amazonpay.in>'), NOW);
    expect(p.issuer).toBe('Amazon Pay');
    expect(p.kind).toBe('balance');
    expect(p.availableBalancePaise).toBe(81473);
  });

  it('keeps a "123456 is OTP" message an OTP (code never survives)', () => {
    const body = '123456 is OTP for txn of Rs.500 on SBI Card ending 4432. Do not share.';
    expect(isOtpMessage(body)).toBe(true);
    const p = parseCardSms(raw(body, 'AX-SBICRD-S'), NOW);
    expect(p.kind).toBe('otp');
    expect(p.redactedBody).not.toContain('123456');
  });
});
