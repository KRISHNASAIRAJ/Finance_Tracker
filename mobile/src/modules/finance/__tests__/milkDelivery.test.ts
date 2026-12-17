import { asMilkDelivery, isSidsFarmDelivery, milkDeliveryDate, SIDS_FARM_MILK_PAISE } from '../sms/milkDelivery';
import type { ParsedCardSms } from '../sms/cardSms';

function parsed(overrides: Partial<ParsedCardSms> = {}): ParsedCardSms {
  return {
    id: 'm1',
    source: 'notification',
    sender: "Sid's Farm",
    receivedAt: Date.parse('2026-12-17T06:27:00+05:30'),
    issuer: null,
    bankKey: null,
    cardLast4: null,
    accountLast4: null,
    kind: 'unknown',
    amountPaise: null,
    merchant: null,
    eventDate: '2026-12-17',
    refId: null,
    availableLimitPaise: null,
    availableBalancePaise: null,
    billAmountPaise: null,
    minimumDuePaise: null,
    dueDate: null,
    isOtp: false,
    confidence: 'low',
    redactedBody: 'Order Delivered Your Order for 17-12-2026 has been delivered.',
    ...overrides,
  };
}

describe('Sid\'s Farm milk delivery', () => {
  it('recognises a delivery notification by sender or by text', () => {
    expect(isSidsFarmDelivery("Sid's Farm", 'Order Delivered')).toBe(true);
    expect(isSidsFarmDelivery('com.example', "Sid's Farm order delivered")).toBe(true);
    expect(isSidsFarmDelivery('com.example', 'Order delivered')).toBe(false);
  });

  it('ignores promotions that are not a delivery', () => {
    expect(isSidsFarmDelivery("Sid's Farm", 'Flat 20% off this week')).toBe(false);
  });

  it('ignores wallet loads and in-transit copies', () => {
    // Regression: a wallet load was captured as a ₹66 milk delivery.
    expect(isSidsFarmDelivery("Sid's Farm", 'Wallet loaded Rs 500 successfully')).toBe(false);
    expect(isSidsFarmDelivery("Sid's Farm", 'Your order will be delivered tomorrow')).toBe(false);
    expect(isSidsFarmDelivery("Sid's Farm", 'Out for delivery')).toBe(false);
  });

  it('reads the delivery date from the message', () => {
    expect(milkDeliveryDate('Your Order for 17-12-2026 has been delivered.')).toBe('2026-12-17');
    expect(milkDeliveryDate('Order delivered on 5 Jan 2026')).toBe('2026-01-05');
    expect(milkDeliveryDate('Your order has been delivered')).toBe(null);
  });

  it('turns the delivery into a milk spend of the subscription amount', () => {
    const p = asMilkDelivery(parsed());
    expect(p.kind).toBe('spend');
    expect(p.amountPaise).toBe(SIDS_FARM_MILK_PAISE);
    expect(p.merchant).toBe("Sid's Farm");
    expect(p.confidence).toBe('high');
  });

  it('leaves unrelated messages untouched', () => {
    const other = parsed({ sender: 'HDFCBK', redactedBody: 'Rs 500 debited from your account' });
    expect(asMilkDelivery(other)).toBe(other);
  });
});
