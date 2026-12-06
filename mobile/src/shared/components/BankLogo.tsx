/**
 * BankLogo / WalletLogo / CardNetworkMark — brand marks for Indian banks,
 * wallets, and card networks, mirroring the web BrandMark (same symbols:
 * SBI keyhole disc, HDFC corner brackets, HSBC sail, Axis A, BoB speed-B,
 * ICICI i, Amazon smile, HP Pay lockup, PhonePe पे disc, BigBasket bb,
 * Mastercard circles; Visa/Amex/RuPay/slice/blinkit/zepto/paytm wordmarks
 * are their actual logos). Unknown names fall back to initials/icon tiles.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { SymbolGlyph, type SymbolKind } from './BankLogoSymbols';


interface BrandStyle {
  bg: string;
  fg: string;
  short: string;
  symbol?: SymbolKind;
}

const BANK_STYLES: Array<{ keys: string[]; style: BrandStyle }> = [
  { keys: ['hdfc'], style: { bg: '#FFFFFF', fg: '#004C8F', short: 'HDFC', symbol: 'hdfc' } },
  { keys: ['state bank', 'sbi'], style: { bg: '#FFFFFF', fg: '#0B5BD7', short: 'SBI', symbol: 'sbi' } },
  { keys: ['icici'], style: { bg: '#002E5D', fg: '#FFFFFF', short: 'ICICI', symbol: 'icici' } },
  { keys: ['axis'], style: { bg: '#FFFFFF', fg: '#A0194B', short: 'AXIS', symbol: 'axis' } },
  { keys: ['baroda', 'bob'], style: { bg: '#F26522', fg: '#FFFFFF', short: 'B', symbol: 'bob' } },
  { keys: ['hsbc'], style: { bg: '#FFFFFF', fg: '#DB0011', short: 'HSBC', symbol: 'hsbc' } },
  { keys: ['kotak'], style: { bg: '#DA251D', fg: '#FFFFFF', short: 'KOTAK' } },
  { keys: ['yes bank'], style: { bg: '#003DA5', fg: '#FFFFFF', short: 'YES' } },
  { keys: ['indusind'], style: { bg: '#802D21', fg: '#FFFFFF', short: 'II' } },
  { keys: ['punjab', 'pnb'], style: { bg: '#8B1E3F', fg: '#FFFFFF', short: 'PNB' } },
  { keys: ['canara'], style: { bg: '#005BAA', fg: '#FFFFFF', short: 'CANARA' } },
  { keys: ['union bank'], style: { bg: '#F26522', fg: '#FFFFFF', short: 'UB' } },
  { keys: ['idfc'], style: { bg: '#00695C', fg: '#FFFFFF', short: 'IDFC' } },
  { keys: ['federal'], style: { bg: '#00529B', fg: '#FFFFFF', short: 'FED' } },
  { keys: ['rbl'], style: { bg: '#002E87', fg: '#FFFFFF', short: 'RBL' } },
  { keys: ['bandhan'], style: { bg: '#0070BC', fg: '#FFFFFF', short: 'BND' } },
  { keys: ['au small', 'au bank'], style: { bg: '#7B2D8B', fg: '#FFFFFF', short: 'AU' } },
  { keys: ['deutsche'], style: { bg: '#0018A8', fg: '#FFFFFF', short: 'DB' } },
  { keys: ['standard chartered', 'scb'], style: { bg: '#0072CE', fg: '#FFFFFF', short: 'SCB' } },
  { keys: ['dbs'], style: { bg: '#E31837', fg: '#FFFFFF', short: 'DBS' } },
  { keys: ['slice'], style: { bg: '#B000F0', fg: '#FFFFFF', short: 'slice' } },
  { keys: ['jupiter'], style: { bg: '#E95420', fg: '#FFFFFF', short: 'JUP' } },
  { keys: ['onecard'], style: { bg: '#171321', fg: '#F2F2F4', short: '1C' } },
  { keys: ['citi'], style: { bg: '#2557D6', fg: '#FFFFFF', short: 'citi' } },
];

const WALLET_BY_ID: Record<string, BrandStyle> = {
  amazon_pay: { bg: '#232F3E', fg: '#FFFFFF', short: 'a', symbol: 'amazon' },
  phonepe: { bg: '#FFFFFF', fg: '#5F259F', short: 'पे', symbol: 'phonepe' },
  zepto: { bg: '#440099', fg: '#FFFFFF', short: 'zepto' },
  blinkit: { bg: '#F8CB46', fg: '#256E00', short: 'blinkit' },
  bigbasket: { bg: '#9DC41E', fg: '#1A1A1A', short: 'bb', symbol: 'bigbasket' },
  hp_pay: { bg: '#1C3D6E', fg: '#FFFFFF', short: 'HP PAY', symbol: 'hp' },
  payzapp: { bg: '#DA251D', fg: '#FFFFFF', short: 'PayZ' },
  gpay: { bg: '#F2F2F4', fg: '#4285F4', short: 'G' },
  paytm: { bg: '#00B9F1', fg: '#002E6E', short: 'paytm' },
};

const WALLET_BY_NAME: Array<[string, BrandStyle]> = [
  ['amazon', WALLET_BY_ID.amazon_pay],
  ['phonepe', WALLET_BY_ID.phonepe],
  ['zepto', WALLET_BY_ID.zepto],
  ['blinkit', WALLET_BY_ID.blinkit],
  ['bigbasket', WALLET_BY_ID.bigbasket],
  ['hp pay', WALLET_BY_ID.hp_pay],
  ['payzapp', WALLET_BY_ID.payzapp],
  ['google pay', WALLET_BY_ID.gpay],
  ['gpay', WALLET_BY_ID.gpay],
  ['paytm', WALLET_BY_ID.paytm],
];

function bankStyleFor(title: string): BrandStyle {
  const lower = title.toLowerCase();
  for (const entry of BANK_STYLES) {
    if (entry.keys.some((k) => lower.includes(k))) return entry.style;
  }
  if (lower.trim() === 'fi') return { bg: '#00B386', fg: '#052E22', short: 'Fi' };
  const initials = title
    .split(/[\s&.-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  return { bg: '#0E2038', fg: '#4DA3FF', short: initials || 'BK' };
}

function walletStyleFor(id?: string, name?: string | null): BrandStyle | null {
  if (id && WALLET_BY_ID[id]) return WALLET_BY_ID[id];
  const lower = (name ?? id ?? '').toLowerCase();
  for (const [keyword, style] of WALLET_BY_NAME) {
    if (lower.includes(keyword)) return style;
  }
  return null;
}

function labelFontSize(label: string, size: number): number {
  const len = label.length;
  if (len <= 2) return size * 0.4;
  if (len === 3) return size * 0.3;
  if (len <= 5) return size * 0.24;
  return size * 0.19;
}

function Tile({ style, size }: { style: BrandStyle; size: number }) {
  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: style.bg,
          width: size,
          height: size,
          borderRadius: Math.max(8, size * 0.3),
        },
      ]}
    >
      {style.symbol ? (
        <SymbolGlyph symbol={style.symbol} size={size} />
      ) : (
        <Text
          style={[styles.text, { color: style.fg, fontSize: labelFontSize(style.short, size) }]}
          numberOfLines={1}
        >
          {style.short}
        </Text>
      )}
    </View>
  );
}

interface BankLogoProps {
  title: string;
  size?: number;
}

export default function BankLogo({ title, size = 32 }: BankLogoProps) {
  return <Tile style={bankStyleFor(title)} size={size} />;
}

export function WalletLogo({
  id,
  name,
  size = 40,
}: {
  id?: string;
  name?: string | null;
  size?: number;
}) {
  const style = walletStyleFor(id, name);
  if (!style) {
    return (
      <View
        style={[
          styles.tile,
          { width: size, height: size, borderRadius: Math.max(8, size * 0.3), backgroundColor: 'rgba(62,230,176,0.15)' },
        ]}
      >
        <Ionicons name="wallet-outline" size={size * 0.48} color="#3EE6B0" />
      </View>
    );
  }
  if (style.symbol === 'phonepe') {
    return <Tile style={style} size={size} />;
  }
  return <Tile style={style} size={size} />;
}

export function CardNetworkMark({
  network,
  bank,
  name,
  size = 40,
}: {
  network?: string | null;
  bank?: string | null;
  name?: string | null;
  size?: number;
}) {
  const net = (network ?? '').toLowerCase();
  if (net.includes('master')) {
    return (
      <View
        style={[
          styles.tile,
          { width: size, height: size, borderRadius: Math.max(8, size * 0.3), backgroundColor: '#1B1B20' },
        ]}
      >
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: size * 0.42, height: size * 0.42, borderRadius: size * 0.21, backgroundColor: '#EB001B' }} />
          <View
            style={{
              width: size * 0.42,
              height: size * 0.42,
              borderRadius: size * 0.21,
              backgroundColor: '#F79E1B',
              marginLeft: -size * 0.18,
              opacity: 0.92,
            }}
          />
        </View>
      </View>
    );
  }
  if (net.includes('visa')) {
    return <Tile style={{ bg: '#1A1F71', fg: '#FFFFFF', short: 'VISA' }} size={size} />;
  }
  if (net.includes('amex') || net.includes('american')) {
    return <Tile style={{ bg: '#2E77BC', fg: '#FFFFFF', short: 'AMEX' }} size={size} />;
  }
  if (net.includes('rupay')) {
    return (
      <View
        style={[
          styles.tile,
          { width: size, height: size, borderRadius: Math.max(8, size * 0.3), backgroundColor: '#F2F2F4' },
        ]}
      >
        <Text style={{ fontSize: size * 0.3, fontWeight: '800', fontStyle: 'italic' }}>
          <Text style={{ color: '#00A651' }}>Ru</Text>
          <Text style={{ color: '#F26522' }}>pay</Text>
        </Text>
      </View>
    );
  }
  const source = bank || name;
  if (source) return <Tile style={bankStyleFor(source)} size={size} />;
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: Math.max(8, size * 0.3), backgroundColor: 'rgba(155,140,255,0.15)' },
      ]}
    >
      <Ionicons name="card-outline" size={size * 0.48} color="#9B8CFF" />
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
