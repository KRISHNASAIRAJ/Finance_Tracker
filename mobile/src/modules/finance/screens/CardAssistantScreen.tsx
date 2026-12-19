/**
 * CardAssistantScreen — "Smart Capturing", the capture hub.
 *
 * OxygenOS layout: circular back / AI actions, an oversized left title, a
 * flat capture card with the big count, and review rows that open the sheet
 * right here. The calculators and Online/Offline/UPI modes are gone.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { PressScale, Screen } from '../../../shared/components/meridian';
import { useFinanceStore, type SmsInboxEntry } from '../store';
import SmsReviewSheet from '../sms/SmsReviewSheet';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { entryTitle, formatPaise, formatWhen, kindIcon } from '../sms/smsPresentation';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'CardAssistant'>;

/** OxygenOS is monochrome + red: statements read red, money in reads mint. */
function hintColor(entry: SmsInboxEntry): string {
  switch (entry.parsed.kind) {
    case 'payment': return mc.mint;
    case 'statement': return mc.red;
    case 'declined': return mc.red;
    case 'balance': return mc.sky;
    default: return mc.textDim;
  }
}

export default function CardAssistantScreen() {
  const navigation = useNavigation<Nav>();
  const smsInbox = useFinanceStore((s) => s.smsInbox);
  const [selected, setSelected] = useState<SmsInboxEntry | null>(null);

  const waiting = useMemo(
    () => smsInbox.filter(
      (e) => e.parsed.kind !== 'otp' && (e.status === 'pending' || e.status === 'needs_review'),
    ),
    [smsInbox],
  );
  const preview = useMemo(() => [...waiting].reverse().slice(0, 3), [waiting]);
  const applied = useMemo(() => smsInbox.filter((e) => e.status === 'applied').length, [smsInbox]);
  const lastApplied = useMemo(
    () => [...smsInbox]
      .filter((e) => e.status === 'applied' && e.parsed.kind !== 'otp')
      .sort((a, b) => b.parsed.receivedAt - a.parsed.receivedAt)[0] ?? null,
    [smsInbox],
  );

  return (
    <Screen bottomInset={40}>
      <View style={styles.topRow}>
        <PressScale
          onPress={() => navigation.goBack()}
          style={styles.circle}
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={19} color={mc.text} />
        </PressScale>
        <PressScale
          onPress={() => navigation.navigate('CardChat')}
          style={[styles.circle, styles.circleRed]}
          accessibilityLabel="Ask AI about your cards"
        >
          <Ionicons name="sparkles" size={19} color="#FFFFFF" />
        </PressScale>
      </View>

      <Text style={styles.h1}>Smart Capturing</Text>
      <Text style={styles.meta}>{waiting.length} waiting · {applied} applied</Text>

      <View style={styles.hero}>
        <View style={styles.heroMain}>
          <Text style={styles.heroKicker}>SMART CAPTURE</Text>
          <Text style={styles.heroValue}>{waiting.length}</Text>
          <View style={styles.heroPills}>
            <View style={styles.pill}><Text style={styles.pillText}>waiting</Text></View>
            <View style={styles.pill}><Text style={styles.pillText}>{applied} applied</Text></View>
          </View>
        </View>
        <PressScale
          style={styles.heroArrow}
          onPress={() => navigation.navigate('CardSmsInbox')}
          accessibilityLabel="Open the capture inbox"
        >
          <Ionicons name="arrow-forward" size={23} color="#FFFFFF" />
        </PressScale>
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>To review</Text>
        <PressScale onPress={() => navigation.navigate('CardSmsInbox')}>
          <Text style={styles.link}>Open inbox</Text>
        </PressScale>
      </View>

      {preview.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>Nothing waiting. New bank messages appear here.</Text>
        </View>
      ) : (
        preview.map((entry) => (
          <PressScale
            key={entry.id}
            onPress={() => setSelected(entry)}
            style={styles.row}
          >
            <View style={[styles.rowIcon, { backgroundColor: `${hintColor(entry)}1A` }]}>
              <Ionicons name={kindIcon(entry)} size={20} color={hintColor(entry)} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle} numberOfLines={1}>{entryTitle(entry)}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {formatWhen(entry.parsed.receivedAt)}
              </Text>
            </View>
            <Text style={styles.rowAmount}>
              {entry.parsed.amountPaise != null ? formatPaise(entry.parsed.amountPaise) : ''}
            </Text>
          </PressScale>
        ))
      )}

      {lastApplied ? (
        <>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>Applied</Text>
            <PressScale onPress={() => navigation.navigate('SmsHistory')}>
              <Text style={styles.link}>History</Text>
            </PressScale>
          </View>
          <PressScale
            onPress={() => navigation.navigate('SmsHistory')}
            style={styles.row}
          >
            <View style={[styles.rowIcon, { backgroundColor: `${mc.mint}1A` }]}>
              <Ionicons name="checkmark" size={20} color={mc.mint} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle} numberOfLines={1}>{entryTitle(lastApplied)}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {formatWhen(lastApplied.parsed.receivedAt)}
              </Text>
            </View>
            <Text style={styles.rowAmount}>
              {lastApplied.parsed.amountPaise != null ? formatPaise(lastApplied.parsed.amountPaise) : ''}
            </Text>
          </PressScale>
        </>
      ) : null}

      <SmsReviewSheet entry={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleRed: { backgroundColor: mc.red },

  h1: { fontSize: 29, fontWeight: '700', letterSpacing: -0.7, color: mc.text },
  meta: { fontSize: 12.5, color: mc.textDim, marginTop: 5, marginBottom: 16 },

  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: mc.card,
    borderRadius: 30,
    padding: 20,
  },
  heroMain: { flex: 1, minWidth: 0 },
  heroKicker: { fontSize: 10.5, fontWeight: '700', letterSpacing: 1.2, color: mc.red },
  heroValue: {
    fontSize: 54,
    lineHeight: 56,
    fontWeight: '700',
    letterSpacing: -2.5,
    color: mc.text,
    marginTop: 4,
  },
  heroPills: { flexDirection: 'row', gap: 6, marginTop: 10 },
  pill: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 10.5, fontWeight: '600', color: mc.textDim },
  heroArrow: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 9,
    paddingHorizontal: 4,
  },
  sectionTitle: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2, color: mc.text },
  link: { fontSize: 12.5, fontWeight: '600', color: mc.red },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 13,
    paddingHorizontal: 14,
    backgroundColor: mc.card,
    borderRadius: 22,
    marginBottom: 8,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 14.5, fontWeight: '600', letterSpacing: -0.1, color: mc.text },
  rowSub: { fontSize: 11.5, color: mc.textDim },
  rowAmount: {
    fontSize: 14.5,
    fontWeight: '600',
    color: mc.text,
    fontVariant: ['tabular-nums'],
  },

  emptyCard: {
    backgroundColor: mc.card,
    borderRadius: 26,
    padding: 18,
  },
  emptyText: { fontSize: 13, color: mc.textDim, lineHeight: 19 },
});
