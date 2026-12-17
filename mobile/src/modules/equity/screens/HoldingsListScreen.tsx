/**
 * HoldingsListScreen — filtered list of all holdings grouped by type (equity/MF/ETF)
 * with current value, P&L, and navigation to edit.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../../shared/theme/colors';
import { spacing, rounded } from '../../../shared/theme/spacing';
import { useInvestmentsStore, holdingDisplayName, allocationCategoryOf } from '../store';
import HoldingLogo from '../../../shared/components/HoldingLogo';
import LineChart from '../../../shared/components/meridian/LineChart';
import { allocationHoldingTrend } from '../holdingTrend';
import { InvestmentsStackParamList } from '../../../navigation/RootNavigator';
import { IS_LIGHT } from '../../../shared/theme/themeMode';

type NavigationProp = NativeStackNavigationProp<InvestmentsStackParamList, 'HoldingsList'>;
type RouteProps = RouteProp<InvestmentsStackParamList, 'HoldingsList'>;

const formatCurrency = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const formatCurrencyDetailed = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;

export default function HoldingsListScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const tab = route.params?.tab ?? 'equity';
  const { holdings, snapshots } = useInvestmentsStore();
  const { width } = useWindowDimensions();

  const isMF = tab === 'mf';
  const filtered = holdings.filter((h) =>
    isMF ? h.type === 'mf' : h.type !== 'mf',
  );

  const totalValue = filtered.reduce((s, h) => s + h.quantity * h.currentPrice, 0);

  // The trend card follows the tab: the Mutual Funds screen charts the
  // Mutual Funds bucket (it used to read the equity bucket on both tabs).
  const allocationBucket = isMF ? 'Mutual Funds' : 'Equity';
  const liveBucketValue = holdings
    .filter((h) => allocationCategoryOf(h) === allocationBucket)
    .reduce((s, h) => s + h.quantity * h.currentPrice, 0);
  const istToday = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const trend = allocationHoldingTrend(snapshots, allocationBucket, liveBucketValue, istToday);
  const chartWidth = Math.max(180, width - spacing.containerPadding * 2 - 40);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.appBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.logoText}>
          {isMF ? 'Mutual Funds' : 'Equity Holdings'}
        </Text>
        <View style={styles.appBarActions}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => navigation.navigate('Watchlist')}
            accessibilityLabel="Watchlist"
          >
            <Ionicons name="star-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add holding" onPress={() => navigation.navigate('AddEditHolding', {})}>
            <Ionicons name="add-circle" size={24} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>TOTAL VALUE</Text>
          <Text style={styles.heroValue}>{formatCurrency(totalValue)}</Text>
          <Text style={styles.heroSub}>{filtered.length} holding{filtered.length !== 1 ? 's' : ''}</Text>
        </View>

        {trend.length >= 2 ? (
          <View style={styles.chartCard}>
            <View style={styles.chartHead}>
              <Text style={styles.heroLabel}>{isMF ? 'MUTUAL FUND TREND' : 'EQUITY TREND'}</Text>
              <Text style={styles.chartValue}>{formatCurrency(trend[trend.length - 1].value)}</Text>
            </View>
            <LineChart
              data={trend.map((p) => p.value)}
              width={chartWidth}
              height={110}
              color={colors.success}
              area
              endDot
            />
            <View style={styles.chartFoot}>
              <Text style={styles.chartFootText}>{trend[0].date}</Text>
              <Text style={styles.chartFootText}>{trend[trend.length - 1].date}</Text>
            </View>
          </View>
        ) : null}

        {filtered.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name={isMF ? 'wallet-outline' : 'trending-up-outline'} size={40} color={colors.outline} />
            <Text style={styles.emptyText}>No {isMF ? 'mutual fund' : 'equity'} holdings yet</Text>
          </View>
        ) : (
          <View style={styles.listCard}>
            {filtered.map((h) => {
              const hTotalValue = h.quantity * h.currentPrice;
              const hTotalCost = h.quantity * h.avgPrice;
              const profitLoss = hTotalValue - hTotalCost;
              const plPercent = hTotalCost > 0 ? ((profitLoss / hTotalCost) * 100).toFixed(1) : '0.0';
              const isProfit = profitLoss >= 0;

              return (
                <TouchableOpacity
                  key={h.id}
                  style={styles.holdingRow}
                  onPress={() => navigation.navigate('HoldingDetail', { holdingId: h.id })}
                >
                  <HoldingLogo symbol={h.symbol} name={h.name} type={h.type} amc={h.amc} size={36} />
                  <View style={styles.holdingLeft}>
                    {isMF ? (
                      <>
                        <Text style={styles.holdingName} numberOfLines={1}>{holdingDisplayName(h)}</Text>
                        <Text style={styles.holdingCode}>{h.symbol}</Text>
                        <Text style={styles.holdingQty}>
                          {h.quantity.toFixed(2)} Units · NAV {formatCurrencyDetailed(h.currentPrice)}
                        </Text>
                      </>
                    ) : (
                      <>
                        <Text style={styles.holdingSymbol}>{h.symbol}</Text>
                        <Text style={styles.holdingName} numberOfLines={1}>{holdingDisplayName(h)}</Text>
                        <Text style={styles.holdingQty}>
                          {h.quantity} Shares · Avg {formatCurrencyDetailed(h.avgPrice)}
                        </Text>
                      </>
                    )}
                  </View>
                  <View style={styles.holdingRight}>
                    <Text style={styles.holdingValue}>{formatCurrency(hTotalValue)}</Text>
                    <View style={[styles.plBadge, { backgroundColor: isProfit ? `${colors.success}15` : `${colors.error}15` }]}>
                      <Text style={[styles.plText, { color: isProfit ? colors.success : colors.error }]}>
                        {isProfit ? '+' : '−'}{formatCurrency(Math.abs(profitLoss))} ({isProfit ? '+' : ''}{plPercent}%)
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  appBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 64,
    paddingHorizontal: spacing.containerPadding,
    borderBottomWidth: 1,
    borderBottomColor: (IS_LIGHT ? 'rgba(20,19,16,0.04)' : 'rgba(255,255,255,0.04)'),
  },
  iconButton: {
    padding: 8,
    borderRadius: rounded.full,
  },
  appBarActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  logoText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  scrollContent: {
    padding: spacing.containerPadding,
    gap: spacing.stackGapLg,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.09)' : 'rgba(155,165,255,0.08)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: rounded.xl,
    padding: 20,
    alignItems: 'center',
    gap: 4,
  },
  heroLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
  },
  heroValue: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.onSurface,
  },
  heroSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  chartCard: {
    backgroundColor: colors.surface,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.09)' : 'rgba(155,165,255,0.08)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: rounded.xl,
    padding: 20,
    gap: 8,
  },
  chartHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  chartValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  chartFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  chartFootText: {
    fontSize: 10.5,
    color: colors.outline,
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
    gap: 8,
  },  emptyText: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.09)' : 'rgba(155,165,255,0.08)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: rounded.xl,
    overflow: 'hidden',
  },
  holdingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: spacing.cardPadding,
    borderBottomWidth: 1,
    borderBottomColor: (IS_LIGHT ? 'rgba(20,19,16,0.04)' : 'rgba(255,255,255,0.04)'),
  },
  holdingLeft: {
    flex: 1,
    marginRight: 12,
  },
  holdingSymbol: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  holdingName: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  holdingCode: {
    fontSize: 11,
    color: colors.outline,
    marginTop: 2,
  },
  holdingQty: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 4,
  },
  holdingRight: {
    alignItems: 'flex-end',
  },
  holdingValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  plBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: rounded.full,
    marginTop: 4,
  },
  plText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
