/**
 * CardAssistantScreen — now "Smart Capturing", the capture hub.
 *
 * The spend simulator, Online/Offline/UPI modes, the card calculator and the
 * IDFC fuel calculator are gone. One screen for captured bank messages: the
 * pending queue is previewed here and the full inbox is one tap away.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import { Card, Label, PressScale, Screen, TopBar } from '../../../shared/components/meridian';
import { useFinanceStore } from '../store';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { entryTitle, formatPaise, formatWhen, kindColor, kindIcon } from '../sms/smsPresentation';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'CardAssistant'>;

export default function CardAssistantScreen() {
  const navigation = useNavigation<Nav>();
  const smsInbox = useFinanceStore((s) => s.smsInbox);

  const waiting = useMemo(
    () => smsInbox.filter(
      (e) => e.parsed.kind !== 'otp' && (e.status === 'pending' || e.status === 'needs_review'),
    ),
    [smsInbox],
  );
  const preview = useMemo(() => [...waiting].reverse().slice(0, 3), [waiting]);
  const applied = useMemo(() => smsInbox.filter((e) => e.status === 'applied').length, [smsInbox]);

  return (
    <Screen bottomInset={40}>
      <TopBar
        variant="left"
        title="Smart Capturing"
        onBack={() => navigation.goBack()}
        right={
          <PressScale
            onPress={() => navigation.navigate('CardChat')}
            style={styles.aiBtn}
            accessibilityLabel="Ask AI about your cards"
          >
            <Ionicons name="sparkles" size={14} color={mc.violet} />
            <Text style={styles.aiText}>Ask AI</Text>
          </PressScale>
        }
      />

      <Card tone="mint" style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={styles.heroMain}>
            <Label color={mc.mint}>SMART CAPTURE</Label>
            <Text style={styles.heroValue}>{waiting.length}</Text>
            <Text style={styles.heroSub}>waiting · {applied} applied</Text>
          </View>
          <PressScale
            style={styles.heroBtn}
            onPress={() => navigation.navigate('CardSmsInbox')}
            accessibilityLabel="Open the capture inbox"
          >
            <Ionicons name="arrow-forward" size={18} color={mc.ink} />
          </PressScale>
        </View>
      </Card>

      <View style={styles.sectionRow}>
        <Label>TO REVIEW</Label>
        <PressScale onPress={() => navigation.navigate('CardSmsInbox')}>
          <Text style={styles.viewAll}>Open inbox</Text>
        </PressScale>
      </View>

      {preview.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>
            Nothing waiting. New bank messages appear here.
          </Text>
        </Card>
      ) : (
        preview.map((entry) => (
          <PressScale
            key={entry.id}
            onPress={() => navigation.navigate('CardSmsInbox')}
            style={styles.row}
          >
            <View style={[styles.rowIcon, { backgroundColor: `${kindColor(entry)}1A` }]}>
              <Ionicons name={kindIcon(entry)} size={16} color={kindColor(entry)} />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: mr.chip,
    backgroundColor: mc.violetDim,
    borderWidth: 1,
    borderColor: 'rgba(155, 140, 255, 0.3)',
  },
  aiText: { fontSize: 11.5, fontWeight: '600', color: mc.violet },

  hero: { padding: 16 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroMain: { flex: 1 },
  heroValue: { fontSize: 34, fontWeight: '600', color: mc.text, marginTop: 4, letterSpacing: -1 },
  heroSub: { fontSize: 12, color: mc.mintText },
  heroBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: mc.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 2,
  },
  viewAll: { fontSize: 12, color: mc.sky, fontWeight: '600' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: mc.card,
    borderWidth: 1,
    borderColor: mc.glassBorder,
    borderRadius: mr.row,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: mr.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 13.5, fontWeight: '500', color: mc.text },
  rowSub: { fontSize: 11, color: mc.textDim },
  rowAmount: { fontSize: 13.5, fontWeight: '600', color: mc.text },

  emptyText: { fontSize: 13, color: mc.textDim, lineHeight: 19 },
});
