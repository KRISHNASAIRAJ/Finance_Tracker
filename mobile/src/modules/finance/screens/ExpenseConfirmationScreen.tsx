/**
 * ExpenseConfirmationScreen — post-add payment receipt.
 *
 * Clean receipt-card design (Kombai Selects reference): a green success
 * seal pops in, the status line blurs up, then a minimal paper receipt
 * card — zigzag torn edges, monogram header, big amount, dashed rows,
 * barcode — springs in beneath. All values come from the saved
 * transaction, never hardcoded. Tapping the receipt replays the entrance.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TouchableOpacity,
  Platform,
  Vibration,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import Svg, { G, Polygon, Rect } from 'react-native-svg';

import { useFinanceStore } from '../store';
import { FinanceStackParamList } from '../../../navigation/RootNavigator';
import useReducedMotion from '../../../shared/components/meridian/useReducedMotion';

type RoutePropType = RouteProp<FinanceStackParamList, 'ExpenseConfirmation'>;
type NavigationProp = NativeStackNavigationProp<FinanceStackParamList, 'ExpenseConfirmation'>;

import { IS_LIGHT } from '../../../shared/theme/themeMode';

// Dark keeps the original near-black page + green seal. Light: the pale
// page, and the seal/back-button go signal orange (single-accent rule).
// The paper receipt palette itself is identical in both modes.
const BG = IS_LIGHT ? '#EDEDE8' : '#14121C';
const PAPER = '#FBFAF6';
const PAPER_INK = '#1B1B1F';
const PAPER_LABEL = '#8A8578';
const PAPER_DASH = '#DCD6C8';
const SEAL = IS_LIGHT ? '#FF4B1F' : '#1DB87A';
const RED = IS_LIGHT ? '#FF4B1F' : '#EB0028';

/** Scalloped seal outline (24-point starburst) for the success badge. */
function sealPoints(cx = 30, cy = 30, outer = 29, inner = 25, points = 24) {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Zigzag torn-paper edge strip (width 300, height 10). */
function zigzagPoints(flip = false) {
  const pts: string[] = [];
  for (let x = 0; x <= 300; x += 10) {
    const peak = x % 20 === 0;
    pts.push(`${x},${flip ? (peak ? 10 : 0) : peak ? 0 : 10}`);
  }
  return pts.join(' ');
}

const BAR_WIDTHS = [
  3, 1.5, 4, 1.5, 3, 1.5, 5, 2, 1.5, 4, 2, 3, 1.5, 5, 2, 1.5, 3, 1.5, 2, 4, 1.5, 3, 2, 1.5,
  5, 1.5, 2, 3, 1.5, 4, 2, 1.5, 5, 2, 3, 1.5, 2, 4, 1.5, 3, 2, 1.5, 5, 2, 1.5, 4, 2, 3,
  1.5, 5, 2, 1.5, 3, 2, 4, 1.5, 2, 3, 1.5, 2,
];

export default function ExpenseConfirmationScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RoutePropType>();
  const { transactionId } = route.params ?? {};

  const { transactions } = useFinanceStore();
  const tx = transactions.find((t) => t.id === transactionId);
  const reduced = useReducedMotion();

  const sealAnim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const titleAnim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const cardAnim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const ctaAnim = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  // Entrance choreography: seal pops, status line rises, receipt springs
  // in, then the CTAs slide up. Replays on card press via replayKey.
  const [replayKey, setReplayKey] = React.useState(0);
  useEffect(() => {
    if (reduced) {
      sealAnim.setValue(1);
      titleAnim.setValue(1);
      cardAnim.setValue(1);
      ctaAnim.setValue(1);
      return;
    }
    sealAnim.setValue(0);
    titleAnim.setValue(0);
    cardAnim.setValue(0);
    ctaAnim.setValue(0);

    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));

    later(() => {
      Animated.spring(sealAnim, {
        toValue: 1,
        stiffness: 220,
        damping: 13,
        mass: 0.9,
        useNativeDriver: true,
      }).start();
    }, 150);

    later(() => {
      Animated.timing(titleAnim, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }, 300);

    later(() => {
      Vibration.vibrate(18);
      Animated.spring(cardAnim, {
        toValue: 1,
        stiffness: 170,
        damping: 19,
        mass: 0.95,
        useNativeDriver: true,
      }).start();
    }, 500);

    later(() => {
      Animated.timing(ctaAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }, 950);

    return () => timers.forEach(clearTimeout);
  }, [replayKey, reduced, sealAnim, titleAnim, cardAnim, ctaAnim]);

  const amountBody = tx
    ? (tx.amount / 100).toLocaleString('en-IN', {
        maximumFractionDigits: 2,
        minimumFractionDigits: 2,
      })
    : '0.00';

  const methodLabel = (() => {
    const raw = (tx as any)?.paymentMode || '';
    if (!raw) return 'Cash';
    const parts = String(raw).split(':');
    return parts.length > 1 && parts[1] ? `${parts[0].toUpperCase()} · ${parts[1]}` : parts[0].toUpperCase();
  })();

  const dateLabel = tx
    ? `${new Date(tx.date).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })}, ${new Date(tx.date)
        .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
        .toLowerCase()}`
    : '';

  const txnShort = tx ? tx.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() : '';
  const isIncome = tx?.type === 'income';
  const description = tx ? tx.notes || tx.category : '';

  // Deterministic barcode bars from the fixed pattern.
  let barX = 0;
  const bars = BAR_WIDTHS.map((w, i) => {
    const x = barX;
    barX += w + 2.2;
    return <Rect key={i} x={x} y="0" width={w} height="34" />;
  });
  const barTotal = barX;

  const handleBackToSpends = () => {
    // Atomic stack reset: AddExpense was `replace`d by this screen, so
    // a plain navigate() to MonthlySpend pushes a NEW Spends screen on
    // top of this receipt — then every back-press replays the receipt.
    // Resetting [FinanceHome, MonthlySpend] destroys the receipt for good.
    navigation.reset({
      index: 1,
      routes: [{ name: 'FinanceHome' }, { name: 'MonthlySpend' }],
    });
  };

  const handleAddAnother = () => {
    navigation.reset({
      index: 1,
      routes: [{ name: 'FinanceHome' }, { name: 'AddExpense' }],
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.stage}>
        {/* Success seal */}
        <Animated.View
          style={[
            styles.sealWrap,
            {
              transform: [{ scale: sealAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
            },
          ]}
        >
          <Svg width={60} height={60} viewBox="0 0 60 60">
            <Polygon points={sealPoints()} fill={SEAL} />
          </Svg>
          <View style={styles.sealCheck}>
            <Ionicons name="checkmark" size={26} color="#FFFFFF" />
          </View>
        </Animated.View>

        {/* Status line — rise only (no fade) */}
        <Animated.Text
          style={[
            styles.statusTitle,
            {
              transform: [
                { translateY: titleAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
                { scale: titleAnim.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
              ],
            },
          ]}
        >
          {isIncome ? 'Income logged' : 'Expense logged'}
        </Animated.Text>

        {/* Receipt card */}
        <Pressable
          onPress={() => setReplayKey((k) => k + 1)}
          accessibilityRole="button"
          accessibilityLabel="Replay the receipt animation"
          style={styles.cardPress}
        >
          <Animated.View
            style={[
              styles.cardWrap,
              {
                transform: [
                  { translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
                  { scale: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
                ],
              },
            ]}
          >
            {/* Zigzag top edge */}
            <Svg width="100%" height={10} viewBox="0 0 300 10" preserveAspectRatio="none">
              <Polygon fill={PAPER} points={zigzagPoints(true)} />
            </Svg>

            <View style={styles.paper}>
              {/* Header — monogram + brand */}
              <View style={styles.brandRow}>
                <View style={styles.monogram}>
                  <Text style={styles.monogramText}>M</Text>
                </View>
                <View>
                  <Text style={styles.brandName}>MERIDIAN</Text>
                  <Text style={styles.brandSub}>Personal finance tracker</Text>
                </View>
              </View>

              {/* Method + txn id */}
              <View style={styles.metaRow}>
                <Text style={styles.metaText}>{methodLabel}</Text>
                <Text style={styles.metaText}>TXN #{txnShort}</Text>
              </View>

              <View style={styles.dashes} />

              {/* Amount */}
              <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}>
                {isIncome ? '+' : '−'}₹{amountBody}
              </Text>
              <Text style={styles.dateLine}>{dateLabel}</Text>

              <View style={styles.dashes} />

              {/* Detail rows */}
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Description</Text>
                <Text style={styles.detailValue} numberOfLines={2}>
                  {description}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Category</Text>
                <Text style={styles.detailValue}>{tx ? tx.category : ''}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Type</Text>
                <Text style={styles.detailValue}>{tx ? tx.type.replace('_', ' ') : ''}</Text>
              </View>

              <View style={styles.dashes} />

              {/* Total */}
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>₹{amountBody}</Text>
              </View>

              {/* Barcode */}
              <Svg
                width="62%"
                height={34}
                viewBox={`0 0 ${barTotal} 34`}
                preserveAspectRatio="none"
                style={styles.barcode}
              >
                <G fill={PAPER_INK}>{bars}</G>
              </Svg>

              <Text style={styles.thanks}>Thank you · see you soon</Text>
            </View>

            {/* Zigzag bottom edge */}
            <Svg width="100%" height={10} viewBox="0 0 300 10" preserveAspectRatio="none">
              <Polygon fill={PAPER} points={zigzagPoints(false)} />
            </Svg>
          </Animated.View>
        </Pressable>
      </View>

      {/* Actions */}
      <Animated.View
        style={[
          styles.actions,
          {
            transform: [
              { translateY: ctaAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
            ],
          },
        ]}
      >
        {transactionId ? (
          <TouchableOpacity
            style={styles.friendButton}
            onPress={() => navigation.navigate('TransactionAttribution', { transactionId })}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Attribute this transaction to a friend"
          >
            <Ionicons name="people-outline" size={18} color={IS_LIGHT ? '#141310' : '#F2F2F4'} />
            <Text style={styles.friendButtonText}>Who was this for?</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBackToSpends}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Back to spends"
        >
          <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
          <Text style={styles.backButtonText}>Back to spends</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleAddAnother}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Add another transaction"
        >
          <Text style={styles.addAnother}>Add another</Text>
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BG,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 36,
    paddingHorizontal: 30,
  },
  sealWrap: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealCheck: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: {
    marginTop: 14,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: IS_LIGHT ? '#141310' : '#F2F2F4',
    textAlign: 'center',
  },
  cardPress: {
    width: '100%',
    maxWidth: 340,
    marginTop: 26,
  },
  cardWrap: {
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 14,
  },
  paper: {
    backgroundColor: PAPER,
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 18,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monogram: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PAPER_INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: {
    color: PAPER,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  brandName: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: PAPER_INK,
  },
  brandSub: {
    fontSize: 11,
    color: PAPER_LABEL,
    marginTop: 1,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  metaText: {
    fontSize: 11,
    letterSpacing: 0.4,
    color: PAPER_LABEL,
  },
  dashes: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER_DASH,
    marginTop: 14,
  },
  amount: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: PAPER_INK,
    marginTop: 14,
  },
  dateLine: {
    fontSize: 12,
    color: PAPER_LABEL,
    marginTop: 3,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginTop: 12,
  },
  detailLabel: {
    fontSize: 12.5,
    color: PAPER_LABEL,
  },
  detailValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 13.5,
    fontWeight: '500',
    color: PAPER_INK,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: PAPER_INK,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '700',
    color: PAPER_INK,
  },
  barcode: {
    alignSelf: 'center',
    marginTop: 18,
  },
  thanks: {
    textAlign: 'center',
    fontSize: 11.5,
    letterSpacing: 0.3,
    color: PAPER_LABEL,
    marginTop: 10,
  },
  actions: {
    paddingHorizontal: 30,
    paddingBottom: Platform.OS === 'android' ? 18 : 30,
    paddingTop: 8,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: RED,
    borderRadius: 24,
    paddingVertical: 15,
  },
  friendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: IS_LIGHT ? 'rgba(20,19,16,0.2)' : 'rgba(255,255,255,0.18)',
    paddingVertical: 13,
    marginBottom: 10,
  },
  friendButtonText: {
    color: IS_LIGHT ? '#141310' : '#F2F2F4',
    fontSize: 15,
    fontWeight: '500',
  },
  backButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  addAnother: {
    textAlign: 'center',
    color: IS_LIGHT ? '#8B8B88' : '#8E8E96',
    fontSize: 14,
    fontWeight: '500',
    paddingTop: 12,
    paddingBottom: 2,
  },
});
