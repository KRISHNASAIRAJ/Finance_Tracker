import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

export type SymbolKind = 'sbi' | 'hdfc' | 'hsbc' | 'axis' | 'bob' | 'icici' | 'amazon' | 'hp' | 'phonepe' | 'bigbasket';

export function SymbolGlyph({ symbol, size }: { symbol: SymbolKind; size: number }) {
  if (symbol === 'sbi') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="10.8" fill="#0B5BD7" />
        <Circle cx="12" cy="11" r="3.3" fill="#FFFFFF" />
        <Rect x="10.9" y="12.2" width="2.2" height="10.8" fill="#FFFFFF" />
      </Svg>
    );
  }
  if (symbol === 'hdfc') {
    return (
      <Svg width={size * 0.92} height={size * 0.92} viewBox="0 0 24 24">
        <Path d="M2.5 2.5h7v3.2H5.7v3.8H2.5z" fill="#ED232A" />
        <Path d="M21.5 2.5h-7v3.2h3.8v3.8h3.2z" fill="#ED232A" />
        <Path d="M2.5 21.5h7v-3.2H5.7v-3.8H2.5z" fill="#ED232A" />
        <Path d="M21.5 21.5h-7v-3.2h3.8v-3.8h3.2z" fill="#ED232A" />
        <Rect x="9.3" y="9.3" width="5.4" height="5.4" fill="#004C8F" />
      </Svg>
    );
  }
  if (symbol === 'hsbc') {
    return (
      <Svg width={size * 1.05} height={size * 0.66} viewBox="0 0 32 20">
        <Path d="M10 2h12l-6 8z" fill="#DB0011" />
        <Path d="M10 18h12l-6-8z" fill="#DB0011" />
        <Path d="M1 10l9-8v16z" fill="#DB0011" />
        <Path d="M31 10l-9-8v16z" fill="#DB0011" />
        <Path d="M10 2v16l6-8z" fill="#FFFFFF" />
        <Path d="M22 18V2l-6 8z" fill="#FFFFFF" />
      </Svg>
    );
  }
  if (symbol === 'axis') {
    return (
      <Svg width={size * 0.9} height={size * 0.86} viewBox="0 0 25 24">
        <Path d="M13.4 2.2 17.6 8.6 12.3 21.8H5.8z" fill="#A0194B" />
        <Path d="M13.9 13.2h6.9l3 8.6h-6.9z" fill="#A0194B" />
      </Svg>
    );
  }
  if (symbol === 'bob') {
    return (
      <Svg width={size * 0.9} height={size * 0.9} viewBox="0 0 24 24">
        <SvgText x="12.6" y="17.5" textAnchor="middle" fontSize="17" fontWeight="900" fontStyle="italic" fill="#FFFFFF">
          B
        </SvgText>
        <Path d="M3.2 19.4 8.6 8.8h1.7L5.4 19.4zM6.4 20.2l7.6-8.6h1.7l-7.6 8.6zM8.8 20.4l10.6-5.5h1.9L11 20.4z" fill="#F26522" />
      </Svg>
    );
  }
  if (symbol === 'icici') {
    return (
      <Svg width={size * 0.86} height={size * 0.86} viewBox="0 0 24 24">
        <Circle cx="12" cy="4.8" r="2.7" fill="#F26522" />
        <Path d="M8.4 20.6c-.5-5.4.7-9.8 3.6-9.8s4.1 4.4 3.6 9.8z" fill="#F26522" />
      </Svg>
    );
  }
  if (symbol === 'amazon') {
    return (
      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: '#FFFFFF', fontSize: size * 0.44, fontWeight: '800', lineHeight: size * 0.44 }}>a</Text>
        <Svg width={size * 0.62} height={size * 0.2} viewBox="0 0 24 8">
          <Path d="M2 1.5C7 6.2 17 6.2 21.4 2" stroke="#FF9900" strokeWidth="2" fill="none" strokeLinecap="round" />
          <Path d="M19.2.7 22 1.5 20.9 4.3Z" fill="#FF9900" />
        </Svg>
      </View>
    );
  }
  if (symbol === 'hp') {
    return (
      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: '#EE2A35', fontSize: size * 0.36, fontWeight: '900', lineHeight: size * 0.38 }}>HP</Text>
        <Text style={{ color: '#FFFFFF', fontSize: size * 0.2, fontWeight: '800', letterSpacing: 2, lineHeight: size * 0.22 }}>PAY</Text>
        <Svg width={size * 0.62} height={size * 0.2} viewBox="0 0 24 8">
          <Path d="M1.5 1C6.5 6.5 17.5 6.5 22.5 1" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" />
        </Svg>
      </View>
    );
  }
  if (symbol === 'phonepe') {
    return (
      <View
        style={{
          width: size * 0.94,
          height: size * 0.94,
          borderRadius: size * 0.47,
          backgroundColor: '#5F259F',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#FFFFFF', fontSize: size * 0.42, fontWeight: '700' }}>पे</Text>
      </View>
    );
  }
  // bigbasket
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
      <Text style={{ color: '#ED1C24', fontSize: size * 0.52, fontWeight: '900', lineHeight: size * 0.52 }}>b</Text>
      <Text style={{ color: '#1A1A1A', fontSize: size * 0.52, fontWeight: '900', lineHeight: size * 0.52, marginLeft: -size * 0.1 }}>b</Text>
    </View>
  );
}
