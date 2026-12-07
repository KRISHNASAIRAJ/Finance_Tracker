/**
 * HoldingLogo — the respective logo mark for a stock / mutual fund / ETF row.
 *
 * Self-contained like BankLogo (no hotlinked brand assets): known Indian
 * stocks get their brand colours (and the real bank symbols for bank stocks:
 * HDFC brackets, SBI keyhole, ICICI i, Axis A, BoB speed-B), mutual funds
 * match by AMC (Parag Parikh, Mirae, HDFC MF, SBI MF, …), and anything
 * unknown falls back to a deterministic initials tile in a stable colour
 * derived from the name — so every holding still gets its own distinct mark.
 * Mirrored by web HoldingMark; keep the tables in step.
 */
import React from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';

import { SymbolGlyph, type SymbolKind } from './BankLogoSymbols';

/** Bundled fund-house logos (downloaded once, shipped with the app). */
export type FundHouseLogoKey = 'ppfas' | 'hdfc' | 'invesco' | 'motilal';

// Bundled PNG logos only. Groww's "nippon_groww.png" is actually WebP under a
// .png name, which AAPT rejects at build time, so Nippon keeps its monogram.
const FUND_HOUSE_LOGOS: Record<FundHouseLogoKey, ImageSourcePropType> = {
  ppfas: require('../../../assets/fundhouses/ppfas.png'),
  hdfc: require('../../../assets/fundhouses/hdfc.png'),
  invesco: require('../../../assets/fundhouses/invesco.png'),
  motilal: require('../../../assets/fundhouses/motilal.png'),
};

export interface HoldingMarkStyle {
  label: string;
  bg: string;
  fg: string;
  symbol?: SymbolKind;
  /** The fund house's real logo (bundled asset) instead of a monogram. */
  logo?: FundHouseLogoKey;
}

interface HoldingMarkInput {
  symbol?: string | null;
  name?: string | null;
  type?: string | null;
  amc?: string | null;
}

const STOCK_STYLES: Array<{ keys: string[]; style: HoldingMarkStyle }> = [
  { keys: ['hdfc bank', 'hdfcbank', 'hdfclife', 'hdfc life'], style: { label: 'HDFC', bg: '#FFFFFF', fg: '#004C8F', symbol: 'hdfc' } },
  { keys: ['state bank', 'sbin', 'sbi life', 'sbilife'], style: { label: 'SBI', bg: '#FFFFFF', fg: '#0B5BD7', symbol: 'sbi' } },
  { keys: ['icici bank', 'icicibank', 'icici prudential life', 'icicipulife'], style: { label: 'ICICI', bg: '#002E5D', fg: '#FFFFFF', symbol: 'icici' } },
  { keys: ['axis bank', 'axisbank'], style: { label: 'AXIS', bg: '#FFFFFF', fg: '#A0194B', symbol: 'axis' } },
  { keys: ['bank of baroda', 'bankbaroda'], style: { label: 'B', bg: '#F26522', fg: '#FFFFFF', symbol: 'bob' } },
  { keys: ['hsbc'], style: { label: 'HSBC', bg: '#FFFFFF', fg: '#DB0011', symbol: 'hsbc' } },
  { keys: ['kotak'], style: { label: 'KOTAK', bg: '#DA251D', fg: '#FFFFFF' } },
  { keys: ['punjab national', 'pnb'], style: { label: 'PNB', bg: '#8B1E3F', fg: '#FFFFFF' } },
  { keys: ['canara'], style: { label: 'CANARA', bg: '#005BAA', fg: '#FFFFFF' } },
  { keys: ['idfc'], style: { label: 'IDFC', bg: '#00695C', fg: '#FFFFFF' } },
  { keys: ['indusind'], style: { label: 'II', bg: '#802D21', fg: '#FFFFFF' } },
  { keys: ['reliance'], style: { label: 'R', bg: '#004C97', fg: '#FFFFFF' } },
  { keys: ['tcs', 'tata consultancy'], style: { label: 'TCS', bg: '#FFFFFF', fg: '#D9261C' } },
  { keys: ['infosys'], style: { label: 'INFY', bg: '#007CC0', fg: '#FFFFFF' } },
  { keys: ['hindustan unilever', 'hindunilvr'], style: { label: 'HUL', bg: '#0057A8', fg: '#FFFFFF' } },
  { keys: ['itc limited', 'itc hotel'], style: { label: 'ITC', bg: '#E8B10E', fg: '#124734' } },
  { keys: ['bharti airtel', 'bhartiatl'], style: { label: 'A', bg: '#ED1C24', fg: '#FFFFFF' } },
  { keys: ['bajaj'], style: { label: 'BAJAJ', bg: '#002B5C', fg: '#FFFFFF' } },
  { keys: ['titan'], style: { label: 'TITAN', bg: '#1A1A1A', fg: '#D4AF37' } },
  { keys: ['adani'], style: { label: 'ADANI', bg: '#0F3B7A', fg: '#FFFFFF' } },
  { keys: ['tata motors', 'tatamotors', 'tmpv', 'tata power', 'tata steel', 'tatastl', 'tata comm', 'tatacomm'], style: { label: 'TATA', bg: '#1C3664', fg: '#FFFFFF' } },
  { keys: ['maruti'], style: { label: 'M', bg: '#003399', fg: '#FFFFFF' } },
  { keys: ['sun pharma', 'sunpharma'], style: { label: 'SUN', bg: '#E31837', fg: '#FFFFFF' } },
  { keys: ['wipro'], style: { label: 'WIPRO', bg: '#501375', fg: '#FFFFFF' } },
  { keys: ['tech mahindra', 'techm'], style: { label: 'TECHM', bg: '#E2231A', fg: '#FFFFFF' } },
  { keys: ['hcltech', 'hcl technologies'], style: { label: 'HCL', bg: '#0F4C9C', fg: '#FFFFFF' } },
  { keys: ['ongc'], style: { label: 'ONGC', bg: '#005BAC', fg: '#FFFFFF' } },
  { keys: ['ntpc'], style: { label: 'NTPC', bg: '#003876', fg: '#FFFFFF' } },
  { keys: ['power grid', 'powergrid'], style: { label: 'POWER', bg: '#0B5394', fg: '#FFFFFF' } },
  { keys: ['coal india', 'coalindia'], style: { label: 'COAL', bg: '#F59E0B', fg: '#1A1A1A' } },
  { keys: ['larsen', 'l&t', 'landt'], style: { label: 'L&T', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['asian paint'], style: { label: 'ASIAN', bg: '#003DA5', fg: '#FFFFFF' } },
  { keys: ['nestle'], style: { label: 'NEST', bg: '#FFFFFF', fg: '#004B8D' } },
  { keys: ['britannia'], style: { label: 'BRIT', bg: '#D22630', fg: '#FFFFFF' } },
  { keys: ['ultratech'], style: { label: 'ULTRA', bg: '#404040', fg: '#FFC72C' } },
  { keys: ['grasim'], style: { label: 'GRAS', bg: '#8C1D40', fg: '#FFFFFF' } },
  { keys: ['hindalco'], style: { label: 'HIND', bg: '#C8102E', fg: '#FFFFFF' } },
  { keys: ['jsw'], style: { label: 'JSW', bg: '#0B2C4A', fg: '#FFFFFF' } },
  { keys: ['hero motocorp', 'heromotoco'], style: { label: 'HERO', bg: '#ED1C24', fg: '#FFFFFF' } },
  { keys: ['eicher'], style: { label: 'EICH', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ["dr reddy", 'drreddy'], style: { label: 'DRR', bg: '#E31837', fg: '#FFFFFF' } },
  { keys: ['cipla'], style: { label: 'CIPLA', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['divis'], style: { label: 'DIVIS', bg: '#007A87', fg: '#FFFFFF' } },
  { keys: ['apollo hosp', 'apollohosp'], style: { label: 'APL', bg: '#005BAB', fg: '#FFFFFF' } },
  { keys: ['max health', 'maxhealth'], style: { label: 'MAX', bg: '#005BAC', fg: '#FFFFFF' } },
  { keys: ['paytm', 'one97'], style: { label: 'paytm', bg: '#00B9F1', fg: '#002E6E' } },
  { keys: ['zomato', 'eternal'], style: { label: 'Z', bg: '#E23744', fg: '#FFFFFF' } },
  { keys: ['swiggy'], style: { label: 'S', bg: '#FC8019', fg: '#FFFFFF' } },
  { keys: ['nykaa'], style: { label: 'N', bg: '#FC2779', fg: '#FFFFFF' } },
  { keys: ['suzlon'], style: { label: 'SUZ', bg: '#F26522', fg: '#FFFFFF' } },
  { keys: ['vedanta'], style: { label: 'VED', bg: '#6C2A6D', fg: '#FFFFFF' } },
  { keys: ['life insurance', 'lic '], style: { label: 'LIC', bg: '#00529B', fg: '#FFFFFF' } },
];

const AMC_STYLES: Array<{ keys: string[]; style: HoldingMarkStyle }> = [
  { keys: ['parag parikh', 'ppfas'], style: { label: 'PPFAS', bg: '#FFFFFF', fg: '#14346B', logo: 'ppfas' } },
  { keys: ['mirae'], style: { label: 'Mirae', bg: '#F26522', fg: '#FFFFFF' } },
  { keys: ['hdfc'], style: { label: 'HDFC', bg: '#FFFFFF', fg: '#ED1C24', logo: 'hdfc' } },
  { keys: ['icici'], style: { label: 'ICICI', bg: '#002E5D', fg: '#FFFFFF', symbol: 'icici' } },
  { keys: ['sbi', 'state bank'], style: { label: 'SBI', bg: '#FFFFFF', fg: '#0B5BD7', symbol: 'sbi' } },
  { keys: ['axis'], style: { label: 'AXIS', bg: '#FFFFFF', fg: '#A0194B', symbol: 'axis' } },
  { keys: ['hsbc'], style: { label: 'HSBC', bg: '#FFFFFF', fg: '#DB0011', symbol: 'hsbc' } },
  { keys: ['baroda bnp', 'bank of baroda'], style: { label: 'B', bg: '#F26522', fg: '#FFFFFF', symbol: 'bob' } },
  { keys: ['nippon'], style: { label: 'NIP', bg: '#DA291C', fg: '#FFFFFF' } },
  { keys: ['kotak'], style: { label: 'KOTAK', bg: '#DA251D', fg: '#FFFFFF' } },
  { keys: ['aditya birla'], style: { label: 'ABSL', bg: '#CC0000', fg: '#FFFFFF' } },
  { keys: ['dsp'], style: { label: 'DSP', bg: '#003DA5', fg: '#FFFFFF' } },
  { keys: ['bandhan'], style: { label: 'BND', bg: '#0070BC', fg: '#FFFFFF' } },
  { keys: ['canara robeco'], style: { label: 'CAN', bg: '#005BAA', fg: '#FFFFFF' } },
  { keys: ['uti'], style: { label: 'UTI', bg: '#8A1538', fg: '#FFFFFF' } },
  { keys: ['tata'], style: { label: 'TATA', bg: '#1C3664', fg: '#FFFFFF' } },
  { keys: ['motilal'], style: { label: 'MO', bg: '#FFFFFF', fg: '#0B2C4A', logo: 'motilal' } },
  { keys: ['quant'], style: { label: 'QUANT', bg: '#111111', fg: '#FFFFFF' } },
  { keys: ['mahindra'], style: { label: 'MM', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['franklin'], style: { label: 'FT', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['pgim'], style: { label: 'PGIM', bg: '#003A70', fg: '#FFFFFF' } },
  { keys: ['sundaram'], style: { label: 'SUN', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['edelweiss'], style: { label: 'EDEL', bg: '#5B2D86', fg: '#FFFFFF' } },
  { keys: ['idbi'], style: { label: 'IDBI', bg: '#00695C', fg: '#FFFFFF' } },
  { keys: ['lic mutual', 'lic mf'], style: { label: 'LIC', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['invesco'], style: { label: 'INV', bg: '#FFFFFF', fg: '#0B3B8C', logo: 'invesco' } },
  { keys: ['samco'], style: { label: 'SAMCO', bg: '#111111', fg: '#FFD02F' } },
  { keys: ['whiteoak', 'white oak'], style: { label: 'WO', bg: '#1A1A1A', fg: '#FFFFFF' } },
  { keys: ['navi'], style: { label: 'NAVI', bg: '#4B2E83', fg: '#FFFFFF' } },
  { keys: ['bank of india'], style: { label: 'BOI', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['union mutual'], style: { label: 'UNION', bg: '#F26522', fg: '#FFFFFF' } },
  { keys: ['iti mutual'], style: { label: 'ITI', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['jm financial'], style: { label: 'JM', bg: '#0B2C4A', fg: '#FFFFFF' } },
  { keys: ['taurus'], style: { label: 'TAU', bg: '#00529B', fg: '#FFFFFF' } },
  { keys: ['zerodha'], style: { label: 'Z', bg: '#4184F3', fg: '#FFFFFF' } },
];

const ETF_STYLES: Array<{ keys: string[]; style: HoldingMarkStyle }> = [
  { keys: ['goldbees', 'gold etf', 'gold bees'], style: { label: 'Au', bg: '#B8860B', fg: '#FFFFFF' } },
  { keys: ['silberbees', 'silver etf'], style: { label: 'Ag', bg: '#8A9199', fg: '#FFFFFF' } },
];

const FALLBACK_PALETTE: Array<{ bg: string; fg: string }> = [
  { bg: '#0F4C9C', fg: '#FFFFFF' },
  { bg: '#6C2A6D', fg: '#FFFFFF' },
  { bg: '#00529B', fg: '#FFFFFF' },
  { bg: '#7B1E26', fg: '#FFFFFF' },
  { bg: '#124734', fg: '#FFFFFF' },
  { bg: '#8C5A00', fg: '#FFFFFF' },
  { bg: '#0B2C4A', fg: '#FFFFFF' },
  { bg: '#501375', fg: '#FFFFFF' },
];

function initialsOf(name: string, symbol: string): string {
  const words = name.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const cleanSymbol = symbol.replace(/[^a-zA-Z0-9]/g, '');
  if (cleanSymbol.length >= 2) return cleanSymbol.slice(0, 2).toUpperCase();
  return (words[0]?.[0] ?? cleanSymbol[0] ?? '?').toUpperCase();
}

function fallbackStyle(symbol: string, name: string): HoldingMarkStyle {
  const seed = `${symbol} ${name}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const color = FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
  return { label: initialsOf(name, symbol), bg: color.bg, fg: color.fg };
}

function matchTable(
  table: Array<{ keys: string[]; style: HoldingMarkStyle }>,
  haystack: string,
): HoldingMarkStyle | null {
  for (const entry of table) {
    if (entry.keys.some((k) => haystack.includes(k))) return entry.style;
  }
  return null;
}

/** Pure style resolution (exported for tests and reuse). */
export function holdingMarkStyle(input: HoldingMarkInput): HoldingMarkStyle {
  const symbol = (input.symbol ?? '').trim();
  const name = (input.name ?? '').trim();
  const type = (input.type ?? '').trim().toLowerCase();
  const haystack = `${symbol} ${name} ${input.amc ?? ''}`.toLowerCase();
  if (type === 'etf') {
    const etf = matchTable(ETF_STYLES, haystack);
    if (etf) return etf;
  }
  if (type === 'mf') {
    const amc = matchTable(AMC_STYLES, haystack);
    if (amc) return amc;
    return fallbackStyle(symbol, name);
  }
  const stock = matchTable(STOCK_STYLES, haystack);
  if (stock) return stock;
  if (type === 'etf') {
    const amc = matchTable(AMC_STYLES, haystack);
    if (amc) return amc;
  }
  return fallbackStyle(symbol, name);
}

function labelFontSize(label: string, size: number): number {
  const len = label.length;
  if (len <= 1) return size * 0.5;
  if (len === 2) return size * 0.4;
  if (len === 3) return size * 0.3;
  if (len <= 5) return size * 0.24;
  return size * 0.19;
}

export default function HoldingLogo({
  symbol,
  name,
  type,
  amc,
  size = 36,
}: HoldingMarkInput & { size?: number }) {
  const style = holdingMarkStyle({ symbol, name, type, amc });
  const radius = Math.max(8, size * 0.3);
  if (style.logo) {
    // The fund house's real logo, bundled with the app (never hotlinked).
    return (
      <Image
        source={FUND_HOUSE_LOGOS[style.logo]}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: style.bg }}
        resizeMode="contain"
        accessible={false}
      />
    );
  }
  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: style.bg,
          width: size,
          height: size,
          borderRadius: radius,
        },
      ]}
    >
      {style.symbol ? (
        <SymbolGlyph symbol={style.symbol} size={size} />
      ) : (
        <Text
          style={[styles.text, { color: style.fg, fontSize: labelFontSize(style.label, size) }]}
          numberOfLines={1}
        >
          {style.label}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  text: {
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
