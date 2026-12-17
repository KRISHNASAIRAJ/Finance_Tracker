/**
 * InvestmentsDashboardScreen — the Wealth tab.
 *
 * Restyled to the Meridian v2 reference: a net-worth headline with a
 * portfolio trend, an allocation bar, holdings rows with sparklines, a goal
 * ring and a loan summary. Price refresh, the action plan, goals, loans,
 * fixed deposits and the AI recommendations button all still work.
 */
import React, { useState, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import {
  Card,
  CountUp,
  Label,
  LineChart,
  PressScale,
  ProgressBar,
  RangeChips,
  Ring,
  Rise,
  Screen,
  SegmentedControl,
  Sparkline,
  StackedShareBar,
  type ShareSegment,
} from '../../../shared/components/meridian';
import DrawerTrigger from '../../../shared/components/DrawerTrigger';
import DraggableFab from '../../../shared/components/DraggableFab';
import {
  useInvestmentsStore,
  allocationBuckets,
  allocationCategoryOf,
  holdingDisplayName,
  holdingValueOf,
  todayPnLSplit,
} from '../store';
import { useEquitySync, syncActionPlan } from '../hooks/useEquitySync';
import { equityHoldingTrend } from '../holdingTrend';
import { BACKFILL_DAILY } from '../data/portfolioHistoryBackfill';
import { useIpoFeed } from '../../ipos/hooks/useIpoFeed';
import { ipoStatusOf, todayIst } from '../../../services/ipoFeed';
import { useAuth } from '../../../services/AuthProvider';
import { processSyncQueue } from '../../../services/syncQueue';
import { supabase } from '../../../services/supabaseClient';
import { summarizeRealized } from '../realizedPnl';
import HoldingLogo from '../../../shared/components/HoldingLogo';
import { IS_LIGHT } from '../../../shared/theme/themeMode';

type NavigationProp = NativeStackNavigationProp<any>;

const ALLOCATION_COLORS: Record<string, string> = {
  'Mutual Funds': mc.violet,
  Equity: mc.red,
  ETF: mc.sky,
  Gold: mc.amber,
  Realty: mc.mint,
  Other: mc.textFaint,
};

export default function InvestmentsDashboardScreen() {
  const navigation = useNavigation<NavigationProp>();
  const {
    holdings,
    goals,
    loans,
    fds,
    snapshots,
    realizedTrades,
    getPortfolioValue,
    getTodayPnL,
    getTotalLoans,
    getTotalFDs,
    getNetWorth,
    portfolioActionPlan,
    setPortfolioActionPlan,
  } = useInvestmentsStore();
  const portfolioValue = getPortfolioValue();
  const todayPnL = getTodayPnL();
  const totalLoans = getTotalLoans();
  const totalFDs = getTotalFDs();
  const netWorth = getNetWorth();
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [activeTab, setActiveTab] = useState<'equity' | 'mf'>('equity');
  const [range, setRange] = useState('1M');
  // Chart scrubbing (tap/drag a chart to see the value at that point)
  const [trendSel, setTrendSel] = useState<number | null>(null);
  const [holdingSel, setHoldingSel] = useState<number | null>(null);
  const { pullFromCloud } = useEquitySync();
  const { feed: ipoFeed } = useIpoFeed();
  const ipoToday = todayIst();
  const openIpos = ipoFeed.filter((ipo) => ipoStatusOf(ipo, ipoToday) === 'open');
  const upcomingIpos = ipoFeed.filter((ipo) => ipoStatusOf(ipo, ipoToday) === 'upcoming');
  const ipoSpotlight = openIpos.length > 0 ? openIpos : upcomingIpos;
  const ipoLabel = openIpos.length > 0 ? 'OPEN' : 'UPCOMING';
  const { user } = useAuth();
  const [editPlan, setEditPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState('');

  useFocusEffect(
    useCallback(() => {
      pullFromCloud();
      processSyncQueue().catch((e: Error) => console.warn('[Investments] syncQueue flush failed:', e));
    }, [pullFromCloud])
  );

  const equityHoldings = holdings.filter((h) => allocationCategoryOf(h) === 'Equity');
  const mfHoldings = holdings.filter((h) => allocationCategoryOf(h) === 'Mutual Funds');
  const activeHoldings = activeTab === 'equity' ? equityHoldings : mfHoldings;
  const previewHoldings = activeHoldings.slice(0, 3);
  const hasMore = activeHoldings.length > 3;

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN', {
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    })}`;
  };

  const formatCurrencyDetailed = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN', {
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    })}`;
  };

  const totalCost = holdings.reduce((sum, h) => sum + h.quantity * h.avgPrice, 0);
  const totalPnL = portfolioValue - totalCost;
  const pnlPct = totalCost > 0 ? ((totalPnL / totalCost) * 100).toFixed(1) : '0.0';
  const isPositive = totalPnL >= 0;

  // ---- Overall portfolio VALUE trend ----
  // Real daily snapshots (portfolio-snapshot cron) merged with the bundled
  // backfill rebuilt from actual purchase lots and market history, so "All
  // time" really reaches back to the first trade in 2023. A live snapshot
  // always wins over a backfilled day with the same date.
  // Keeps dates alongside values so chart scrubbing can label each point.
  const mergedHistory = useMemo(() => {
    const live = snapshots.map((s) => ({
      date: String(s.date).slice(0, 10),
      value: s.totalValue,
    }));
    const firstLive = live.reduce((min, s) => (s.date < min ? s.date : min), '9999-12-31');
    const backfill = BACKFILL_DAILY.filter(([d]) => d < firstLive).map(([d, v]) => ({
      date: d,
      value: v,
    }));
    return [...backfill, ...live].sort((a, b) => a.date.localeCompare(b.date));
  }, [snapshots]);

  const trendPoints = useMemo(() => {
    if (mergedHistory.length === 0) return [] as Array<{ date: string; value: number }>;
    // Ranges on the net-worth card: 1W / 1M / 6M / 1Y / ALL.
    const days =
      range === '1W' ? 7 : range === '1M' ? 30 : range === '6M' ? 182 : range === 'ALL' ? Infinity : 365;
    const cutoff = days === Infinity ? 0 : Date.now() - days * 86400000;
    const filtered = mergedHistory.filter((s) => new Date(s.date).getTime() >= cutoff);
    // A range with fewer than 2 points still shows the full history so the
    // chart is never blank; the chips stay visible so the range can change.
    const picked = filtered.length > 1 ? filtered : mergedHistory;
    return picked.map((s) => ({ date: s.date, value: s.value / 100 }));
  }, [mergedHistory, range]);
  const trendSeries = useMemo(() => trendPoints.map((p) => p.value), [trendPoints]);

  // ---- Stock holding value trend ----
  // The Equity bucket of each daily snapshot is the market value of the stock
  // holdings that day; today's live value closes the line at "now". Tapping
  // the chart scrubs it, showing the date and value under the line.
  const holdingTrend = useMemo(() => {
    const live = holdings
      .filter((h) => allocationCategoryOf(h) === 'Equity')
      .reduce((sum, h) => sum + holdingValueOf(h), 0);
    return equityHoldingTrend(snapshots, live, todayIst());
  }, [holdings, snapshots]);
  const holdingSeries = useMemo(() => holdingTrend.map((p) => p.value / 100), [holdingTrend]);

  // ---- Realized P&L (closed trades) — a NUMBER only, never a chart line ----
  // The value trend lives in the Net Wealth card above; P&L range windows
  // also trapped users (empty window hid the chart and its own chips).
  const realizedSummary = useMemo(() => summarizeRealized(realizedTrades), [realizedTrades]);
  // Mutual funds are not part of the closed-trade import, so their live
  // unrealized P&L is shown next to the realized number instead.
  const mfValue = mfHoldings.reduce((sum, h) => sum + holdingValueOf(h), 0);
  const mfCost = mfHoldings.reduce((sum, h) => sum + h.quantity * h.avgPrice, 0);
  const mfPnl = mfValue - mfCost;
  const formatSigned = (paise: number) => {
    const sign = paise < 0 ? '−' : '+';
    return `${sign}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  };
  const formatDay = (isoDate: string) => {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // ---- Allocation ----
  const allocation = useMemo(() => {
    const buckets = allocationBuckets(holdings);
    const total = buckets.reduce((s, b) => s + b.value, 0);
    if (!Number.isFinite(total) || total === 0) return { total: 0, segments: [] as ShareSegment[], rows: [] as any[] };
    const rows = buckets.map((b) => ({
      category: b.category,
      value: b.value,
      pct: (b.value / total) * 100,
    }));
    const segments: ShareSegment[] = rows.map((r) => ({
      key: r.category,
      value: r.value,
      color: ALLOCATION_COLORS[r.category] ?? mc.textFaint,
      minWidth: 2,
    }));
    return { total, segments, rows };
  }, [holdings]);

  const handleRefreshPrices = async () => {
    setRefreshingPrices(true);
    try {
      await supabase.functions.invoke('refresh-portfolio-prices', { body: {} });
      if (user?.id) {
        await pullFromCloud();
      }

      // Day-change push — fire immediately after the cloud day-change update
      // so the user gets the move without waiting for the 8:30 PM snapshot.
      const store = useInvestmentsStore.getState();
      const dayPnL = store.getTodayPnL();
      const totalValue = store.getPortfolioValue();
      if (dayPnL !== 0) {
        const { scheduleImmediate } = await import('../../../services/notificationService');
        const lakhs = (totalValue / 10000000).toFixed(2);
        const changeStr = `₹${Math.abs(dayPnL / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
        const pct = store.holdings.length > 0
          ? ((dayPnL / Math.max(1, totalValue - dayPnL)) * 100).toFixed(1)
          : '0.0';
        scheduleImmediate(
          '📈 Portfolio Day Change',
          `${dayPnL >= 0 ? 'Up' : 'Down'} ${changeStr} (${dayPnL >= 0 ? '+' : ''}${pct}%) · ₹${lakhs}L total`,
          'portfolio',
          { type: 'PORTFOLIO_REPORT', dedupKey: `daychange_${new Date().toISOString().slice(0, 13)}` },
        );
      }
    } catch (e) {
      console.warn('[Investments] refresh prices failed:', e);
    }
    setRefreshingPrices(false);
  };

  const handleStartEditPlan = () => {
    setDraftPlan(portfolioActionPlan || '');
    setEditPlan(true);
  };

  const handleSavePlan = async () => {
    setPortfolioActionPlan(draftPlan);
    setEditPlan(false);
    if (user?.id) {
      syncActionPlan(user.id, draftPlan).catch(() => {});
    }
  };

  const handleCancelEditPlan = () => {
    setEditPlan(false);
    setDraftPlan('');
  };

  const firstGoal = goals[0];
  const goalProgress = firstGoal && firstGoal.target > 0
    ? Math.min(1, firstGoal.current / firstGoal.target)
    : 0;
  const firstLoan = loans[0];

  // ---- Action plan as steps ----
  // The plan is stored as plain text (bullets or paragraphs); every non-empty
  // line is a step, `[x]` marks it done. Tapping a step rewrites the text, so
  // the stored plan stays human-editable.
  const planSteps = useMemo(() => {
    if (!portfolioActionPlan) return [] as Array<{ raw: string; text: string; done: boolean }>;
    return portfolioActionPlan
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((raw) => ({
        raw,
        done: /\[x\]/i.test(raw),
        text: raw.replace(/^[-•]\s*/, '').replace(/^\[[ x]\]\s*/i, '').trim(),
      }));
  }, [portfolioActionPlan]);
  const planDone = planSteps.filter((s) => s.done).length;

  const togglePlanStep = (raw: string, done: boolean) => {
    const next = (portfolioActionPlan || '')
      .split('\n')
      .map((line) => {
        if (line.trim() !== raw) return line;
        if (done) return line.replace(/\[x\]/i, '[ ]');
        if (/\[ \]/.test(line)) return line.replace(/\[ \]/, '[x]');
        return `- [x] ${line.replace(/^[-•]\s*/, '')}`;
      })
      .join('\n');
    setPortfolioActionPlan(next);
    if (user?.id) syncActionPlan(user.id, next).catch(() => {});
  };

  return (
    <Screen
      bottomInset={120}
      // Floating layer (not scroll content): inside the ScrollView this
      // button scrolled with the page and rode across the charts.
      floating={
        <DraggableFab
          icon="sparkles"
          color={mc.white}
          storageKey="meridian-fab-wealth"
          onPress={() => navigation.navigate('AIRecommendations')}
          accessibilityLabel="Ask AI for portfolio recommendations"
        />
      }
    >

      {/* Header */}
      <Rise index={0}>
        <View style={styles.header}>
          <DrawerTrigger />
          <Text style={styles.headerTitle}>Wealth</Text>
          <PressScale
            onPress={() => navigation.navigate('AIRecommendations')}
            scale={0.9}
            style={styles.aiButton}
            accessibilityLabel="AI recommendations"
          >
            <Ionicons name="sparkles" size={17} color={mc.redSoft} />
          </PressScale>
          <PressScale
            onPress={() => navigation.navigate('PortfolioHistory')}
            scale={0.9}
            style={styles.aiButton}
            accessibilityLabel="Portfolio history"
          >
            <Ionicons name="time-outline" size={17} color={mc.textDim} />
          </PressScale>
        </View>
      </Rise>

      {/* Net worth */}
      <Rise index={1}>
        <Card style={IS_LIGHT ? styles.heroCardBlack : undefined}>
          <View style={styles.nwTopRow}>
            <Label>NET WEALTH</Label>
            <PressScale
              onPress={handleRefreshPrices}
              scale={0.9}
              style={styles.refreshBtn}
              accessibilityLabel="Refresh prices"
            >
              <Ionicons
                name={refreshingPrices ? 'sync' : 'refresh'}
                size={15}
                color={mc.textDim}
              />
            </PressScale>
          </View>
          <View style={styles.nwValueRow}>
            <CountUp
              value={netWorth / 100}
              format={(n) => `₹${Math.round(n).toLocaleString('en-IN')}`}
              style={styles.nwValue}
            />
            <View
              style={[
                styles.trendBadge,
                { backgroundColor: isPositive ? mc.mintDim : mc.redDim },
              ]}
            >
              <Ionicons
                name={isPositive ? 'trending-up' : 'trending-down'}
                size={11}
                color={isPositive ? mc.mint : mc.redSoft}
              />
              <Text style={[styles.trendText, { color: isPositive ? mc.mint : mc.redSoft }]}>
                {isPositive ? '+' : ''}
                {pnlPct}%
              </Text>
            </View>
          </View>

          {snapshots.length === 0 && BACKFILL_DAILY.length === 0 ? (
            <Text style={styles.scrubHint}>
              Portfolio value history builds up from daily snapshots
            </Text>
          ) : (
            <>
              <Label small>OVERALL PORTFOLIO VALUE</Label>
              {trendSeries.length > 1 ? (
                <>
                  <LineChart
                    data={trendSeries}
                    width={280}
                    height={84}
                    color={
                      IS_LIGHT
                        ? mc.signal
                        : trendSeries[trendSeries.length - 1] >= trendSeries[0]
                          ? mc.mint
                          : mc.redSoft
                    }
                    area
                    selectedIndex={trendSel}
                    onSelectPoint={setTrendSel}
                    style={styles.nwChart}
                  />
                  {trendSel !== null && trendPoints[trendSel] ? (
                    <Text style={styles.scrubLabel}>
                      {formatDay(trendPoints[trendSel].date)} · ₹
                      {Math.round(trendPoints[trendSel].value).toLocaleString('en-IN')} portfolio
                      value
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.scrubHint}>
                  No portfolio snapshots in this range yet — pick a wider range below
                </Text>
              )}
              {/* Chips stay visible even when the range is empty, so there is
                  always a way back — an empty window can never trap the user. */}
              <RangeChips
                options={['1W', '1M', '6M', '1Y', 'ALL']}
                value={range}
                onChange={(v) => {
                  setRange(v);
                  setTrendSel(null);
                }}
              />
            </>
          )}

          <View style={styles.statRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{formatCurrency(totalCost)}</Text>
              <Label small>INVESTED</Label>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: isPositive ? mc.mint : mc.redSoft }]}>
                {isPositive ? '+' : ''}
                {formatCurrency(totalPnL)}
                <Text style={styles.statPct}> ({isPositive ? '+' : ''}{pnlPct}%)</Text>
              </Text>
              <Label small>RETURNS</Label>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: mc.redSoft }]}>
                {totalLoans > 0 ? '−' : ''}
                {formatCurrency(totalLoans)}
              </Text>
              <Label small>LOANS</Label>
            </View>
          </View>
        </Card>
      </Rise>

      {/* IPOs — auto-fed mainboard calendar; tap for the full tracker */}
      <Rise index={2}>
        <PressScale onPress={() => navigation.navigate('IpoTracker')} scale={0.99}>
          <Card style={styles.ipoCard}>
            <View style={styles.ipoTopRow}>
              <View style={styles.ipoIcon}>
                <Ionicons name="trending-up" size={15} color={mc.red} />
              </View>
              <View style={styles.ipoCountBlock}>
                <Text style={styles.ipoCount}>{ipoSpotlight.length}</Text>
                <Text style={styles.ipoCountLabel}>
                  {ipoLabel} IPO{ipoSpotlight.length === 1 ? '' : 'S'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={mc.textGhost} />
            </View>
            <Text style={styles.ipoNames} numberOfLines={2}>
              {ipoSpotlight.length === 0
                ? 'No mainboard IPOs in the window'
                : ipoSpotlight
                    .slice(0, 2)
                    .map((ipo) => ipo.name.replace(/ Limited$/, ''))
                    .join(' · ') + (ipoSpotlight.length > 2 ? ` +${ipoSpotlight.length - 2}` : '')}
            </Text>
          </Card>
        </PressScale>
      </Rise>

      {/* Realized P&L — closed trades only (holdings above stay Kite-synced) */}
      {realizedTrades.length > 0 || mfHoldings.length > 0 ? (
        <Rise index={2}>
          <Card>
            <View style={styles.nwTopRow}>
              <Label>REALIZED P&L</Label>
            </View>
            <Text
              style={[
                styles.realizedValue,
                { color: realizedSummary.totalProfitPaise < 0 ? mc.redSoft : mc.mint },
              ]}
            >
              {formatSigned(realizedSummary.totalProfitPaise)}
            </Text>

            {holdingSeries.length > 1 ? (
              <>
                <Label small>STOCK HOLDINGS VALUE</Label>
                <LineChart
                  data={holdingSeries}
                  width={280}
                  height={84}
                  color={
                    holdingSeries[holdingSeries.length - 1] >= holdingSeries[0]
                      ? mc.mint
                      : mc.redSoft
                  }
                  area
                  selectedIndex={holdingSel}
                  onSelectPoint={setHoldingSel}
                  style={styles.nwChart}
                />
                {holdingSel !== null && holdingTrend[holdingSel] ? (
                  <Text style={styles.scrubLabel}>
                    {formatDay(holdingTrend[holdingSel].date)} · ₹
                    {Math.round(holdingTrend[holdingSel].value / 100).toLocaleString('en-IN')} stock
                    value
                  </Text>
                ) : (
                  <Text style={styles.scrubHint}>
                    Tap the chart to see your stock value on a date
                  </Text>
                )}
              </>
            ) : (
              <Text style={styles.scrubHint}>
                Stock value history builds up from daily snapshots
              </Text>
            )}

            <View style={styles.statRow}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{realizedSummary.winRatePct.toFixed(0)}%</Text>
                <Label small>WIN RATE</Label>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: mc.mint }]}>
                  {realizedSummary.best ? formatSigned(realizedSummary.best.profitPaise) : '—'}
                </Text>
                <Label small>BEST TRADE</Label>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: mc.redSoft }]}>
                  {realizedSummary.worst ? formatSigned(realizedSummary.worst.profitPaise) : '—'}
                </Text>
                <Label small>WORST TRADE</Label>
              </View>
            </View>

            {mfHoldings.length > 0 ? (
              <View style={styles.mfRow}>
                <View style={styles.mfLeft}>
                  <Label small>MUTUAL FUNDS · {formatCurrency(mfValue)}</Label>
                  <Text style={styles.mfSub}>invested {formatCurrency(mfCost)}</Text>
                </View>
                <Text style={[styles.mfPnl, { color: mfPnl >= 0 ? mc.mint : mc.redSoft }]}>
                  {mfPnl >= 0 ? '+' : ''}
                  {formatCurrency(mfPnl)}
                </Text>
              </View>
            ) : null}
          </Card>
        </Rise>
      ) : null}

      {/* Allocation */}
      {allocation.total > 0 ? (
        <Rise index={2}>
          <PressScale onPress={() => navigation.navigate('AllocationDetail')} scale={0.99}>
            <Card>
              <View style={styles.rowBetween}>
                <Label>ALLOCATION</Label>
                <Text style={styles.rowValue}>{formatCurrency(allocation.total)}</Text>
              </View>
              <StackedShareBar
                segments={allocation.segments}
                height={14}
                style={styles.allocBar}
              />
              <View style={styles.allocLegend}>
                {allocation.rows.map((r) => (
                  <View key={r.category} style={styles.allocItem}>
                    <View
                      style={[
                        styles.allocDot,
                        { backgroundColor: ALLOCATION_COLORS[r.category] ?? mc.textFaint },
                      ]}
                    />
                    <Text style={styles.allocLabel} numberOfLines={1}>
                      {r.category} {r.pct.toFixed(1)}%
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          </PressScale>
        </Rise>
      ) : null}

      {/* Holdings */}
      <Rise index={3}>
        <Card>
          <View style={styles.rowBetween}>
            <Label>HOLDINGS · {holdings.length}</Label>
            <PressScale
              onPress={() => navigation.navigate('AddEditHolding', {})}
              scale={0.9}
              accessibilityLabel="Add holding"
            >
              <Ionicons name="add" size={18} color={mc.redSoft} />
            </PressScale>
          </View>

          <SegmentedControl
            options={[
              { key: 'equity', label: 'Equity' },
              { key: 'mf', label: 'Mutual Funds' },
            ]}
            value={activeTab}
            onChange={(k) => setActiveTab(k as 'equity' | 'mf')}
            style={styles.holdingsSegment}
          />

          {activeHoldings.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons
                name={activeTab === 'equity' ? 'trending-up-outline' : 'wallet-outline'}
                size={28}
                color={mc.textGhost}
              />
              <Text style={styles.emptyText}>
                No {activeTab === 'equity' ? 'equity' : 'mutual fund'} holdings yet
              </Text>
              <Text style={styles.emptySubtext}>
                {activeTab === 'equity'
                  ? 'Add stocks or sync from Kite'
                  : 'Add mutual funds or sync from Zerodha Coin'}
              </Text>
            </View>
          ) : (
            <>
              {previewHoldings.map((h, idx) => {
                const totalValue = h.quantity * h.currentPrice;
                const totalCostH = h.quantity * h.avgPrice;
                const profitLoss = totalValue - totalCostH;
                const plPercent = totalCostH > 0 ? ((profitLoss / totalCostH) * 100).toFixed(1) : '0.0';
                const isProfit = profitLoss >= 0;
                const isMF = h.type === 'mf';

                return (
                  <PressScale
                    key={h.id}
                    onPress={() => navigation.navigate('HoldingDetail', { holdingId: h.id })}
                    scale={0.99}
                    style={[styles.holdingRow, idx > 0 && styles.holdingDivider]}
                  >
                    <HoldingLogo
                      symbol={h.symbol}
                      name={h.name}
                      type={h.type}
                      amc={h.amc}
                      size={36}
                    />
                    <View style={styles.holdingMain}>
                      <Text style={styles.holdingTitle} numberOfLines={1}>
                        {isMF ? holdingDisplayName(h) : h.symbol}
                      </Text>
                      <Text style={styles.holdingSub} numberOfLines={1}>
                        {isMF
                          ? `${h.quantity.toFixed(2)} units · NAV ${formatCurrencyDetailed(h.currentPrice)}`
                          : `${h.quantity} share${h.quantity === 1 ? '' : 's'} · avg ${formatCurrencyDetailed(h.avgPrice)}`}
                      </Text>
                    </View>
                    <Sparkline
                      data={[h.avgPrice / 100, h.currentPrice / 100]}
                      width={48}
                      height={22}
                      color={isProfit ? mc.mint : mc.redSoft}
                    />
                    <View style={styles.holdingRight}>
                      <Text style={styles.holdingValue}>{formatCurrency(totalValue)}</Text>
                      <Text style={[styles.holdingPct, { color: isProfit ? mc.mint : mc.redSoft }]}>
                        {isProfit ? '+' : '−'}₹
                        {(Math.abs(profitLoss) / 100).toLocaleString('en-IN', {
                          maximumFractionDigits: 0,
                        })}
                      </Text>
                      <Text style={[styles.holdingPct, { color: mc.textFaint }]}>
                        {isProfit ? '+' : ''}
                        {plPercent}%
                      </Text>
                    </View>
                  </PressScale>
                );
              })}
              {hasMore ? (
                <PressScale
                  onPress={() => navigation.navigate('HoldingsList', { tab: activeTab })}
                  scale={0.97}
                  style={styles.viewAllBtn}
                >
                  <Text style={styles.viewAllText}>
                    View all {activeTab === 'equity' ? 'equity' : 'MF'} holdings ({activeHoldings.length})
                  </Text>
                  <Ionicons name="chevron-forward" size={15} color={mc.redSoft} />
                </PressScale>
              ) : null}
            </>
          )}
        </Card>
      </Rise>

      {/* Goal ring + loan summary */}
      <View style={styles.twoUp}>
        {firstGoal ? (
          <Rise index={4} style={styles.flexCell}>
            <PressScale
              onPress={() => navigation.navigate('AddEditGoal', { goalId: firstGoal.id })}
              scale={0.98}
            >
              <Card style={styles.goalCard}>
                <Ring progress={goalProgress} size={52} stroke={6} color={mc.amber}>
                  <Text style={styles.goalRingText}>{Math.round(goalProgress * 100)}%</Text>
                </Ring>
                <View style={styles.goalTextWrap}>
                  <Label small>GOAL</Label>
                  <Text style={styles.goalName} numberOfLines={1}>
                    {firstGoal.name}
                  </Text>
                  <Text style={styles.goalSub}>
                    {formatCurrency(firstGoal.current)} of {formatCurrency(firstGoal.target)}
                  </Text>
                </View>
              </Card>
            </PressScale>
          </Rise>
        ) : null}

        {firstLoan ? (
          <Rise index={5} style={styles.flexCell}>
            <PressScale onPress={() => navigation.navigate('LoansManager')} scale={0.98}>
              <Card style={styles.loanCard}>
                <Label small color={mc.redSoft}>LOAN · {firstLoan.name.toUpperCase()}</Label>
                <Text style={styles.loanAmount}>{formatCurrency(firstLoan.amount)}</Text>
                <Text style={styles.loanSub}>
                  {loans.length} loan{loans.length === 1 ? '' : 's'} ·{' '}
                  {formatCurrency(totalLoans)} total
                </Text>
              </Card>
            </PressScale>
          </Rise>
        ) : null}
      </View>

      {/* Investment goals */}
      <Rise index={6}>
        <Card>
          <View style={styles.rowBetween}>
            <Label>INVESTMENT GOALS</Label>
            <PressScale
              onPress={() => navigation.navigate('AddEditGoal', {})}
              scale={0.9}
              accessibilityLabel="Add goal"
            >
              <Ionicons name="add" size={18} color={mc.redSoft} />
            </PressScale>
          </View>
          {goals.length === 0 ? (
            <Text style={styles.emptySubtext}>No goals yet — add one to track your progress.</Text>
          ) : (
            goals.map((g) => {
              const progress = g.target > 0 ? Math.min(1, g.current / g.target) : 0;
              return (
                <PressScale
                  key={g.id}
                  onPress={() => navigation.navigate('AddEditGoal', { goalId: g.id })}
                  scale={0.99}
                  style={styles.goalRow}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.goalRowName} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={styles.goalPercent}>{Math.round(progress * 100)}%</Text>
                  </View>
                  <ProgressBar
                    value={progress}
                    color={mc.amber}
                    height={6}
                    style={styles.goalBar}
                  />
                  <View style={styles.rowBetween}>
                    <Text style={styles.goalDetail}>
                      {formatCurrency(g.current)} of {formatCurrency(g.target)}
                    </Text>
                    <Text style={styles.goalDetail}>Target: {new Date(g.dueDate).getFullYear()}</Text>
                  </View>
                </PressScale>
              );
            })
          )}
        </Card>
      </Rise>

      {/* Portfolio action plan */}
      <Rise index={7}>
        <Card>
          <View style={styles.rowBetween}>
            <View style={styles.planTitleRow}>
              <Ionicons name="document-text-outline" size={15} color={mc.violet} />
              <Label>PORTFOLIO ACTION PLAN</Label>
            </View>
          </View>
          {editPlan ? (
            <View style={styles.planEditContainer}>
              <TextInput
                style={styles.planInput}
                value={draftPlan}
                onChangeText={setDraftPlan}
                placeholder="Enter your action plan..."
                placeholderTextColor={mc.textFaint}
                multiline
                textAlignVertical="top"
              />
              <View style={styles.planEditActions}>
                <PressScale onPress={handleCancelEditPlan} scale={0.95}>
                  <Text style={styles.planCancelText}>Cancel</Text>
                </PressScale>
                <PressScale onPress={handleSavePlan} scale={0.95}>
                  <Text style={styles.planSaveText}>Save</Text>
                </PressScale>
              </View>
            </View>
          ) : planSteps.length > 0 ? (
            <View style={styles.planSteps}>
              <View style={styles.planProgressRow}>
                <Text style={styles.planProgressText}>
                  {planDone}/{planSteps.length} done
                </Text>
                <PressScale onPress={handleStartEditPlan} scale={0.95}>
                  <Text style={styles.planEditLink}>Edit</Text>
                </PressScale>
              </View>
              {planSteps.map((step) => (
                <TouchableOpacity
                  key={step.raw}
                  style={styles.planStepRow}
                  onPress={() => togglePlanStep(step.raw, step.done)}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: step.done }}
                  accessibilityLabel={step.text}
                >
                  <Ionicons
                    name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={16}
                    color={step.done ? mc.mint : mc.textFaint}
                  />
                  <Text style={[styles.planStepText, step.done && styles.planStepDone]} numberOfLines={3}>
                    {step.text}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <PressScale onPress={handleStartEditPlan} scale={0.98}>
              <View style={styles.planEmptyState}>
                <Ionicons name="add-circle-outline" size={18} color={mc.textDim} />
                <Text style={styles.planEmptyText}>Add your portfolio action plan</Text>
              </View>
            </PressScale>
          )}
        </Card>
      </Rise>

      {/* Loans */}
      {loans.length > 0 ? (
        <Rise index={8}>
          <Card>
            <View style={styles.rowBetween}>
              <View style={styles.planTitleRow}>
                <Ionicons name="wallet-outline" size={15} color={mc.redSoft} />
                <Label>LOANS · {formatCurrency(totalLoans)}</Label>
              </View>
              <PressScale
                onPress={() => navigation.navigate('LoansManager')}
                scale={0.9}
                accessibilityLabel="Manage loans"
              >
                <Ionicons name="add" size={18} color={mc.redSoft} />
              </PressScale>
            </View>
            {loans.map((l) => (
              <View key={l.id} style={styles.loanRow}>
                <View style={[styles.loanDot, { backgroundColor: mc.redSoft }]} />
                <Text style={styles.loanRowName} numberOfLines={1}>
                  {l.name}
                </Text>
                <Text style={styles.loanRowAmount}>−{formatCurrency(l.amount)}</Text>
              </View>
            ))}
          </Card>
        </Rise>
      ) : null}

      {/* Fixed deposits */}
      {fds.length > 0 ? (
        <Rise index={9}>
          <Card>
            <View style={styles.rowBetween}>
              <View style={styles.planTitleRow}>
                <Ionicons name="lock-closed-outline" size={15} color={mc.sky} />
                <Label>FIXED DEPOSITS · {formatCurrency(totalFDs)}</Label>
              </View>
              <PressScale
                onPress={() => navigation.navigate('LoansManager')}
                scale={0.9}
                accessibilityLabel="Manage fixed deposits"
              >
                <Ionicons name="add" size={18} color={mc.redSoft} />
              </PressScale>
            </View>
            {fds.map((f) => (
              <View key={f.id} style={styles.loanRow}>
                <View style={[styles.loanDot, { backgroundColor: mc.sky }]} />
                <Text style={styles.loanRowName} numberOfLines={1}>
                  {f.name}
                </Text>
                <Text style={[styles.loanRowAmount, { color: mc.mint }]}>
                  +{formatCurrency(f.amount)}
                </Text>
              </View>
            ))}
          </Card>
        </Rise>
      ) : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  ipoCard: {
    gap: 10,
  },
  ipoTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ipoIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.redDim,
  },
  ipoCountBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  ipoCount: {
    fontSize: 26,
    fontWeight: '500',
    color: mc.text,
  },
  ipoCountLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1,
    color: mc.textDim,
  },
  ipoNames: {
    fontSize: 12,
    color: mc.textDim,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
  },
  headerTitle: {
    flex: 1,
    fontSize: 26,
    fontWeight: '500',
    color: mc.text,
  },
  aiButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: mc.redDim,
    alignItems: 'center',
    justifyContent: 'center',
  },

  nwTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  refreshBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nwValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  heroCardBlack: {
    backgroundColor: mc.cardBlack,
  },
  nwValue: {
    fontSize: 36,
    fontWeight: IS_LIGHT ? '800' : '500',
    color: IS_LIGHT ? '#FFFFFF' : mc.text,
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  trendText: {
    fontSize: 12,
    fontWeight: '600',
  },
  nwChart: {
    marginTop: 8,
    alignSelf: 'stretch',
  },
  scrubLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.text,
    marginTop: 4,
  },
  scrubHint: {
    fontSize: 11,
    color: mc.textFaint,
    marginTop: 4,
  },
  realizedValue: {
    fontSize: 30,
    fontWeight: '500',
    marginTop: 4,
  },
  mfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
    paddingTop: 10,
    marginTop: 2,
  },
  mfLeft: {
    gap: 2,
  },
  mfSub: {
    fontSize: 10,
    color: mc.textGhost,
  },
  mfPnl: {
    fontSize: 16,
    fontWeight: '600',
  },
  statRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
    marginTop: 12,
    paddingTop: 10,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 15,
    fontWeight: '500',
    color: mc.text,
    marginBottom: 2,
  },
  statPct: {
    fontSize: 11,
    fontWeight: '500',
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: mc.line,
    marginVertical: 2,
  },

  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowValue: {
    fontSize: 12,
    color: mc.textDim,
  },
  allocBar: {
    marginVertical: 12,
  },
  allocLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  allocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  allocDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  allocLabel: {
    fontSize: 13,
    color: mc.text,
  },

  holdingsSegment: {
    marginVertical: 12,
  },
  holdingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  holdingDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  holdingMain: {
    flex: 1,
    minWidth: 0,
  },
  holdingTitle: {
    fontSize: 15,
    color: mc.text,
  },
  holdingSub: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 2,
  },
  holdingRight: {
    alignItems: 'flex-end',
    minWidth: 92,
  },
  holdingValue: {
    fontSize: 15,
    color: mc.text,
  },
  holdingPct: {
    fontSize: 11,
    marginTop: 2,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 10,
    backgroundColor: 'transparent',
  },
  viewAllText: {
    fontSize: 12,
    color: mc.redSoft,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 22,
  },
  emptyText: {
    fontSize: 14,
    color: mc.textDim,
    marginTop: 8,
  },
  emptySubtext: {
    fontSize: 12,
    color: mc.textFaint,
    marginTop: 4,
  },

  twoUp: {
    flexDirection: 'row',
    gap: 10,
  },
  flexCell: {
    flex: 1,
  },
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  goalRingText: {
    fontSize: 11,
    fontWeight: '600',
    color: mc.text,
  },
  goalTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  goalName: {
    fontSize: 14,
    fontWeight: '500',
    color: mc.text,
    marginTop: 2,
  },
  goalSub: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 2,
  },
  loanCard: {
    justifyContent: 'center',
    minHeight: 84,
  },
  loanAmount: {
    fontSize: 18,
    fontWeight: '500',
    color: mc.text,
    marginVertical: 4,
  },
  loanSub: {
    fontSize: 11,
    color: mc.textDim,
  },

  goalRow: {
    marginTop: 12,
    backgroundColor: 'transparent',
  },
  goalRowName: {
    fontSize: 14,
    color: mc.text,
    flex: 1,
    marginRight: 8,
  },
  goalPercent: {
    fontSize: 13,
    color: mc.amber,
    fontWeight: '600',
  },
  goalBar: {
    marginVertical: 6,
  },
  goalDetail: {
    fontSize: 11,
    color: mc.textDim,
  },

  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  planEditContainer: {
    marginTop: 10,
    gap: 10,
  },
  planInput: {
    backgroundColor: mc.raised,
    borderRadius: 14,
    padding: 12,
    color: mc.text,
    fontSize: 14,
    minHeight: 120,
    maxHeight: 220,
  },
  planEditActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
  },
  planCancelText: {
    fontSize: 14,
    color: mc.textDim,
  },
  planSaveText: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '600',
  },
  planContent: {
    fontSize: 13,
    color: mc.text,
    lineHeight: 20,
    marginTop: 10,
  },
  planSteps: {
    marginTop: 10,
    gap: 4,
  },
  planProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  planProgressText: {
    fontSize: 11,
    color: mc.textDim,
    letterSpacing: 0.4,
  },
  planEditLink: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.redSoft,
  },
  planStepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingVertical: 7,
  },
  planStepText: {
    flex: 1,
    fontSize: 13,
    color: mc.text,
    lineHeight: 19,
  },
  planStepDone: {
    color: mc.textDim,
    textDecorationLine: 'line-through',
  },
  planEmptyState: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  planEmptyText: {
    fontSize: 13,
    color: mc.textDim,
  },

  loanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  loanDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  loanRowName: {
    flex: 1,
    fontSize: 14,
    color: mc.text,
  },
  loanRowAmount: {
    fontSize: 14,
    color: mc.redSoft,
    fontWeight: '500',
  },
});
