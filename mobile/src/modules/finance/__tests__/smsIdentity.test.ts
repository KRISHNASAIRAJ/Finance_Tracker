import { hashText, smsIdentity } from '../sms/smsIdentity';

const base = {
  refId: null as string | null,
  sender: 'AX-HDFCBK-S',
  receivedAt: 1766000000000,
  redactedBody: 'Rs 500 debited from your account',
};

describe('smsIdentity', () => {
  it('is stable for the same message (survives a reinstall)', () => {
    expect(smsIdentity(base)).toBe(smsIdentity({ ...base }));
  });

  it('uses the reference when present, so identical payments stay distinct', () => {
    const a = smsIdentity({ ...base, refId: 'UPI 111111111111' });
    const b = smsIdentity({ ...base, refId: 'UPI 222222222222' });
    // Separators are normalized: the bank masks its own ref differently in
    // each message, the alphanumerics are the identity.
    expect(a).toBe('ref:UPI111111111111');
    expect(a).not.toBe(b);
  });

  it('separates different timestamps and different bodies', () => {
    expect(smsIdentity(base)).not.toBe(smsIdentity({ ...base, receivedAt: base.receivedAt + 1 }));
    expect(smsIdentity(base)).not.toBe(smsIdentity({ ...base, redactedBody: 'Rs 501 debited' }));
  });

  it('hashes deterministically', () => {
    expect(hashText('hello')).toBe(hashText('hello'));
    expect(hashText('hello')).not.toBe(hashText('hellp'));
  });
});
