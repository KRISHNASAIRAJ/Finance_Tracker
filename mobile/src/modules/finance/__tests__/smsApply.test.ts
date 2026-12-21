/**
 * planSmsApplication tests — how a parsed bank message maps onto a card.
 * All amounts are integer paise, like the rest of the finance store.
 */
import { parseCardSms, type RawCardSms } from '../sms/cardSms';
import {
  findAccountForSms,
  findCardForSms,
  planAccountSmsApplication,
  planSmsApplication,
  type CreditCard,
  type Transaction,
} from '../store';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const AT = Date.parse('2026-12-13T22:43:00.000Z');

const SBI_SPEND =
  'Rs.522.00 spent on your SBI Credit Card ending 4432 at AMAZONPAYINDIAPR on 13/12/26.';
const SBI_PAYMENT =
  'We have received payment of Rs.5,000.00 via BBPS & the same has been credited to your SBI Credit Card. Your available limit is Rs.56,134.19.';
const HDFC_STATEMENT =
  'Your HDFC Bank Credit Card statement: Total Amount Due Rs.12,345.67, Minimum Due Rs.617.00, Payment Due Date 05/01/27.';

const raw = (body: string, sender = 'AX-SBICRD-S', id = 'm1'): RawCardSms => ({
  id, sender, body, receivedAt: AT, source: 'sms',
});

const card = (over: Partial<CreditCard> = {}): CreditCard => ({
  id: 'c1',
  name: 'SBI Card',
  network: 'VISA',
  endingWith: '4432',
  billingDay: 20,
  balance: 100000,
  dueDate: '2026-12-20T00:00:00.000Z',
  cardLimit: 2000000,
  ...over,
});

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1',
  type: 'expense',
  amount: 52200,
  currency: 'INR',
  date: new Date(AT).toISOString(),
  category: 'Shopping',
  source: 'manual',
  linkedCardId: 'c1',
  ...over,
});

describe('findCardForSms', () => {
  it('matches by last four digits', () => {
    const parsed = parseCardSms(raw(SBI_SPEND), NOW);
    const found = findCardForSms([card(), card({ id: 'c2', endingWith: '9999' })], parsed);
    expect(found?.id).toBe('c1');
  });

  it('matches the only card of the bank when there is no last four', () => {
    const parsed = parseCardSms(raw(SBI_PAYMENT, 'AD-SBICRD-S'), NOW);
    expect(parsed.cardLast4).toBeNull();
    expect(findCardForSms([card()], parsed)?.id).toBe('c1');
    expect(findCardForSms([card(), card({ id: 'c2', endingWith: '1111' })], parsed)).toBeNull();
  });

  it('a message naming both an A/c and a card still matches the card', () => {
    // The merged platform + bank + card copy carries the bank's A/c AND the
    // card number: the card number decides, the SBI bank account is not
    // picked just because the user has one.
    const parsed = { ...parseCardSms(raw(SBI_SPEND), NOW), accountLast4: '0955' };
    expect(findCardForSms([card()], parsed)?.id).toBe('c1');
    // An A/c-only message is still never a card.
    expect(findCardForSms([card()], { ...parsed, cardLast4: null })).toBeNull();
  });
});

describe('planSmsApplication', () => {
  it('turns a spend into a card transaction + outstanding increase', () => {
    const parsed = parseCardSms(raw(SBI_SPEND), NOW);
    const plan = planSmsApplication(parsed, [card()], []);
    expect(plan).not.toBeNull();
    expect(plan?.kind).toBe('spend');
    expect(plan?.next.balance).toBe(152200);
    expect(plan?.next.currentOutstanding).toBe(152200);
    expect(plan?.transaction?.amount).toBe(52200);
    expect(plan?.transaction?.linkedCardId).toBe('c1');
  });

  it('refuses to double-count a spend that is already a transaction', () => {
    const parsed = parseCardSms(raw(SBI_SPEND), NOW);
    expect(planSmsApplication(parsed, [card()], [tx()])).toBeNull();
  });

  it('reduces the outstanding and raises paidAmount on a payment', () => {
    const parsed = parseCardSms(raw(SBI_PAYMENT, 'AD-SBICRD-S'), NOW);
    const plan = planSmsApplication(parsed, [card({ paidAmount: 10000 })], []);
    expect(plan?.kind).toBe('payment');
    expect(plan?.next.balance).toBe(0);
    expect(plan?.next.currentOutstanding).toBe(0);
    expect(plan?.next.paidAmount).toBe(510000);
  });

  it('stores the statement bill and due date', () => {
    const parsed = parseCardSms(raw(HDFC_STATEMENT, 'HDFCBK'), NOW);
    const hdfc = card({ id: 'h1', name: 'HDFC Card', endingWith: '1060', balance: 0 });
    const plan = planSmsApplication(parsed, [hdfc], []);
    expect(plan?.kind).toBe('statement');
    expect(plan?.next.billAmount).toBe(1234567);
    expect(plan?.next.dueDate).toBe('2027-01-05');
  });

  it('corrects the outstanding from an available-limit alert', () => {
    const parsed = parseCardSms(
      raw('Your SBI Credit Card available limit is Rs.18,000.00.', 'AX-SBICRD-S'),
      NOW,
    );
    const plan = planSmsApplication(parsed, [card({ balance: 500000 })], []);
    expect(plan?.kind).toBe('balance');
    expect(plan?.next.balance).toBe(200000);
  });

  it('returns null when no card matches', () => {
    const parsed = parseCardSms(raw(SBI_SPEND), NOW);
    expect(planSmsApplication(parsed, [], [])).toBeNull();
  });
});

describe('bank account balance alerts', () => {
  const HDFC_BALANCE =
    'Available Bal in HDFC Bank A/c XX0955 as on yesterday:13-DEC-26 is INR 4,513.60. Cheques are subject to clearing.';

  it('matches the account by bank name and plans an absolute balance', () => {
    const parsed = parseCardSms(raw(HDFC_BALANCE, 'HDFCBK'), NOW);
    const accounts = [{ id: 'a1', title: 'HDFC Bank', amount: 100000 }];
    expect(findAccountForSms(accounts, parsed)?.id).toBe('a1');
    const plan = planAccountSmsApplication(parsed, accounts);
    expect(plan?.account.id).toBe('a1');
    expect(plan?.balancePaise).toBe(451360);
  });

  it('never guesses between two accounts of the same bank', () => {
    const parsed = parseCardSms(raw(HDFC_BALANCE, 'HDFCBK'), NOW);
    const accounts = [
      { id: 'a1', title: 'HDFC Bank', amount: 0 },
      { id: 'a2', title: 'HDFC Savings', amount: 0 },
    ];
    expect(findAccountForSms(accounts, parsed)).toBeNull();
    expect(planAccountSmsApplication(parsed, accounts)).toBeNull();
    expect(planAccountSmsApplication(parsed, accounts, 'a2')?.account.id).toBe('a2');
  });

  it('is not a balance plan for an ordinary spend', () => {
    const parsed = parseCardSms(raw(SBI_SPEND), NOW);
    expect(planAccountSmsApplication(parsed, [{ id: 'a1', title: 'SBI Bank', amount: 0 }])).toBeNull();
  });
});
