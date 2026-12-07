import { holdingMarkStyle } from '../HoldingLogo';

describe('holdingMarkStyle', () => {
  it('bank stocks reuse the real bank symbols', () => {
    expect(holdingMarkStyle({ symbol: 'HDFCBANK', type: 'equity' }).symbol).toBe('hdfc');
    expect(holdingMarkStyle({ symbol: 'SBIN', type: 'equity' }).symbol).toBe('sbi');
    expect(holdingMarkStyle({ symbol: 'ICICIBANK', type: 'equity' }).symbol).toBe('icici');
    expect(holdingMarkStyle({ symbol: 'AXISBANK', type: 'equity' }).symbol).toBe('axis');
  });

  it('known large-cap stocks get brand colours', () => {
    const reliance = holdingMarkStyle({ symbol: 'RELIANCE', name: 'Reliance Industries', type: 'equity' });
    expect(reliance.label).toBe('R');
    expect(reliance.bg).toBe('#004C97');
    expect(holdingMarkStyle({ symbol: 'TCS', type: 'equity' }).label).toBe('TCS');
    expect(holdingMarkStyle({ symbol: 'INFY', name: 'Infosys', type: 'equity' }).label).toBe('INFY');
  });

  it('mutual funds match by AMC', () => {
    expect(holdingMarkStyle({ name: 'Parag Parikh Flexi Cap Fund', type: 'mf' }).label).toBe('PP');
    expect(holdingMarkStyle({ name: 'Mirae Asset Large Cap Fund', type: 'mf' }).label).toBe('Mirae');
    expect(holdingMarkStyle({ name: 'HDFC Flexi Cap Fund', type: 'mf' }).symbol).toBe('hdfc');
    expect(holdingMarkStyle({ name: 'SBI Bluechip Fund', type: 'mf' }).symbol).toBe('sbi');
  });

  it('unknown holdings fall back to deterministic initials tiles', () => {
    const a = holdingMarkStyle({ symbol: 'KPITTECH', name: 'KPIT Technologies Ltd', type: 'equity' });
    const b = holdingMarkStyle({ symbol: 'KPITTECH', name: 'KPIT Technologies Ltd', type: 'equity' });
    expect(a.label).toBe('KT');
    expect(a).toEqual(b);
    const mf = holdingMarkStyle({ name: 'Zzz Unknown Opportunities Fund', type: 'mf' });
    expect(mf.label).toBe('ZU');
  });

  it('gold/silver ETFs get metal marks', () => {
    expect(holdingMarkStyle({ symbol: 'GOLDBEES', name: 'Nippon India Gold ETF', type: 'etf' }).label).toBe('Au');
    expect(holdingMarkStyle({ symbol: 'SILVERBEES', name: 'Nippon India Silver ETF', type: 'etf' }).label).toBe('Ag');
  });
});
