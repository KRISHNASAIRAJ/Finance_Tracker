/**
 * themeMode — dark is the shipped design and the default; light is the
 * guanmo widget-grid palette selected at load from the persisted choice.
 * These tests pin both so a token edit can't silently restyle dark mode.
 */

describe('dark palette (default, unchanged)', () => {
  it('boots dark when no mode was stashed', () => {
    const { initialThemeMode, IS_LIGHT } = require('../themeMode');
    expect(initialThemeMode).toBe('dark');
    expect(IS_LIGHT).toBe(false);
  });

  it('keeps the original meridian tokens', () => {
    const { mc } = require('../meridian');
    expect(mc.canvas).toBe('#0A0A0C');
    expect(mc.card).toBe('#131316');
    expect(mc.mint).toBe('#3EE6B0');
    expect(mc.red).toBe('#EB0028');
    expect(mc.violet).toBe('#9B8CFF');
    expect(mc.text).toBe('#F2F2F4');
  });

  it('keeps the original tracend tokens', () => {
    const { tc, progressTrack } = require('../tracend');
    expect(tc.canvas).toBe('#0A0A0C');
    expect(tc.success).toBe('#3EE6B0');
    expect(progressTrack.height).toBe(1.5);
  });
});

describe('light palette (guanmo widget-grid)', () => {
  it('selects the light overrides when the entry stashed "light"', () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prev = g.__MERIDIAN_THEME_MODE__;
    g.__MERIDIAN_THEME_MODE__ = 'light';
    try {
      jest.isolateModules(() => {
        const { mc, mv } = require('../meridian');
        expect(mc.canvas).toBe('#EDEDE8');
        expect(mc.card).toBe('#FFFFFF');
        expect(mc.cardBlack).toBe('#101010');
        expect(mc.mint).toBe('#FF4B1F');
        expect(mc.violet).toBe('#FF4B1F');
        expect(mc.red).toBe('#141310');
        expect(mc.text).toBe('#141310');
        expect(mv.good).toBe('#FF4B1F');
        expect(mv.attention).toBe('#141310');
      });
      jest.isolateModules(() => {
        const { tc, progressTrack, navigationTheme } = require('../tracend');
        expect(tc.canvas).toBe('#EDEDE8');
        expect(tc.surface).toBe('#FFFFFF');
        expect(tc.signal).toBe('#FF4B1F');
        expect(tc.textPrimary).toBe('#141310');
        expect(progressTrack.height).toBe(14);
        expect(navigationTheme.dark).toBe(false);
      });
      jest.isolateModules(() => {
        const { op } = require('../oneplus');
        expect(op.canvas).toBe('#EDEDE8');
        expect(op.card).toBe('#FFFFFF');
        expect(op.mint).toBe('#FF4B1F');
      });
    } finally {
      if (prev === undefined) delete g.__MERIDIAN_THEME_MODE__;
      else g.__MERIDIAN_THEME_MODE__ = prev;
    }
  });
});
