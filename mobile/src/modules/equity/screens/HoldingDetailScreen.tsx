/**
 * HoldingDetailScreen — one holding, read-first.
 *
 * Instead of landing in an edit form, tapping a fund or stock opens its real
 * market history (NAV for mutual funds via mfapi.in, daily close for equities
 * via Yahoo Finance) plus its position stats. Kite-synced holdings have no
 * edit affordance at all; manually added ones keep a footer button.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { mc, mr } from '../../../shared/theme/meridian';
import {
  Card,
  Label,
  LineChart,
  PressScale,
  RangeChips,
  Screen,
  TopBar,
} from '../../../shared/components/meridian';
import { holdingDisplayName, MF_SIP_DAY, useInvestmentsStore } from '../store';
import { fetchHoldingHistory, type HistoryPoint } from '../marketHistory';
import { monthlyInvestedFor, type MonthlyInvested } from '../monthlyInvested';
import { useFinanceStore } from '../../finance/store';
import { InvestmentsStackParamList } from '../../../navigation/RootNavigator';

type NavigationProp = NativeStackNavigationProp<InvestmentsStackParamList, 'HoldingDetail'>;
type RouteParams = RouteProp<InvestmentsStackParamList, 'HoldingDetail'>;

const RANGE_DAYS: Record<string, number> = {
  '1M': 30,
  '6M': 182,
  '1Y': 365,
  ALL: Number.POSITIVE_INFINITY,
};

export default function HoldingDetailScreen() {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const holdingId = route.params.holdingId;
  const holding = useInvestmentsStore((s) => s.holdings.find((h) => h.id === holdingId));

  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState('1M');
  const [selected, setSelected] = useState<number | null>(null);

  const isMF = holding?.type === 'mf';
  const symbolKey = holding ? `${holding.type}:${holding.schemeCode ?? ''}:${holding.symbol}` : '';

  useEffect(() => {
    if (!holding) return undefined;
    let cancelled = false;
    setLoading(true);
    fetchHoldingHistory(holding)
      .then((points) => {
        if (!cancelled) setHistory(points);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Refetch only when the identity of the holding changes (not every render).
  }, [symbolKey]);

  const visiblePoints = useMemo(() => {
    if (history.length === 0) return [] as HistoryPoint[];
    const days = RANGE_DAYS[range] ?? 30;
    if (days === Number.POSITIVE_INFINITY) return history;
    const cutoff = Date.now() - days * 86400000;
    const filtered = history.filter((p) => new Date(p.date).getTime() >= cutoff);
    // A short range with too few points still shows the full history so the
    // chart is never blank; the chips stay visible to change the range.
    return filtered.length > 1 ? filtered : history;
  }, [history, range]);
  const series = useMemo(() => visiblePoints.map((p) => p.value / 100), [visiblePoints]);

  // Real purchase lots for this instrument, month by month (empty when no
  // confident match exists — never someone else's purchases).
  const monthly = useMemo<MonthlyInvested[]>(() => {
    if (!holding) return [];
    const real = monthlyInvestedFor(holding);
    const sip = holding.sipAmount ?? 0;
    // A SIP keeps adding every month: extend the matched lots to this month
    // so the staircase never freezes at the last exported month.
    if (sip > 0 && real.length > 0) {
      const [ly, lm] = real[real.length - 1].month.split('-').map(Number);
      const d = new Date(ly, (lm || 1) - 1, 1);
      const now = new Date();
      const out = [...real];
      let next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      while (next <= now) {
        out.push({
          month: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`,
          amount: sip,
        });
        next = new Date(next.getFullYear(), next.getMonth() + 1, 1);
      }
      return out;
    }
    // A SIP fund with no (or a single month of) lot history would draw a flat
    // chart. Every month since the first SIP added the same amount, so the
    // staircase is rebuilt from the SIP and the total invested.
    if (real.length >= 2) return real;
    if (sip <= 0) return real;
    const total = holding.quantity * holding.avgPrice;
    const months = Math.max(1, Math.round(total / sip));
    const now = new Date();
    const out: MonthlyInvested[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push({
        month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        amount: sip,
      });
    }
    return out;
    // Identity of the holding, not the object reference.
  }, [holding?.name, holding?.symbol, holding?.sipAmount, holding?.quantity, holding?.avgPrice]);
  // The invested value only grows: chart the running total, so a constant SIP
  // draws a rising staircase instead of twelve equal flat bars. The running
  // total is computed over EVERY month first — slicing to 12 and then summing
  // restarted the total at zero, which flattened the graph.
  const cumulativeMonths = useMemo(() => {
    let run = 0;
    return monthly.map((m) => {
      run += m.amount;
      return { month: m.month, amount: run };
    });
  }, [monthly]);
  const lastMonths = useMemo(() => cumulativeMonths.slice(-12), [cumulativeMonths]);
  const monthlySeries = useMemo(() => lastMonths.map((m) => m.amount), [lastMonths]);

  // Entry date: the earliest transaction linked to this holding, so the P&L
  // chart starts where the position actually started.
  const entryAt = useMemo(() => {
    if (!holding) return null;
    const linked = useFinanceStore
      .getState()
      .transactions.filter((t) => (t as { linkedHoldingId?: string }).linkedHoldingId === holding.id)
      .map((t) => new Date(t.date).getTime())
      .filter((t) => Number.isFinite(t));
    return linked.length ? Math.min(...linked) : null;
  }, [holding?.id]);

  // P&L since entry: (NAV/price − avg cost) × units, with the entry (zero)
  // as a dashed line. A closed position disappears here and lives in the
  // realized P&L instead.
  const pnlSinceEntry = useMemo(() => {
    if (!holding) return [] as HistoryPoint[];
    return visiblePoints.filter(
      (p) => entryAt === null || new Date(p.date).getTime() >= entryAt,
    );
  }, [visiblePoints, entryAt, holding?.id]);
  const pnlSeries = useMemo(
    () => (holding
      ? pnlSinceEntry.map((p) => (p.value - holding.avgPrice) * holding.quantity)
      : []),
    [pnlSinceEntry, holding?.avgPrice, holding?.quantity],
  );

  if (!holding) {
    return (
      <Screen bottomInset={36}>
        <TopBar title="Holding" onBack={() => navigation.goBack()} variant="center" />
        <Text style={styles.empty}>This holding was removed.</Text>
      </Screen>
    );
  }

  const value = holding.quantity * holding.currentPrice;
  const cost = holding.quantity * holding.avgPrice;
  const pnl = value - cost;
  const pnlPct = cost > 0 ? ((pnl / cost) * 100).toFixed(1) : '0.0';
  const isProfit = pnl >= 0;
  const formatCurrency = (paise: number) =>
    `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  const formatDecimal = (paise: number) =>
    `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  const formatDay = (isoDate: string) => {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const formatStamp = (ms: number) =>
    new Date(ms).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  const canEdit = holding.source !== 'kite_sync';

  return (
    <Screen bottomInset={36}>
      <TopBar
        title={isMF ? holdingDisplayName(holding) : holding.symbol}
        subtitle={isMF ? holding.amc : holding.name}
        onBack={() => navigation.goBack()}
        variant="center"
      />

      {/* Position hero */}
      <Card>
        <Label>VALUE</Label>
        <View style={styles.heroRow}>
          <Text style={styles.heroValue}>{formatCurrency(value)}</Text>
          <View style={[styles.pnlPill, { backgroundColor: isProfit ? mc.mintDim : mc.redDim }]}>
            <Text style={[styles.pnlText, { color: isProfit ? mc.mint : mc.redSoft }]}>
              {isProfit ? '+' : '−'}
              {formatCurrency(Math.abs(pnl))} ({isProfit ? '+' : ''}
              {pnlPct}%)
            </Text>
          </View>
        </View>
        <Text style={styles.heroSub}>
          {holding.quantity.toFixed(isMF ? 2 : 0)} units · invested {formatCurrency(cost)}
        </Text>
      </Card>

      {/* Real market history */}
      <Card>
        <View style={styles.rowBetween}>
          <Label>PERFORMANCE</Label>
          <Text style={styles.sourceText}>{isMF ? 'NAV history' : 'Close price'}</Text>
        </View>
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={mc.redSoft} />
          </View>
        ) : series.length > 1 ? (
          <>
            <LineChart
              data={series}
              width={280}
              height={120}
              color={series[series.length - 1] >= series[0] ? mc.mint : mc.redSoft}
              area
              selectedIndex={selected}
              onSelectPoint={setSelected}
              style={styles.chart}
            />
            <Text style={styles.scrubLabel}>
              {selected !== null && visiblePoints[selected]
                ? `${formatDay(visiblePoints[selected].date)} · ${formatDecimal(visiblePoints[selected].value)}`
                : `${formatDay(visiblePoints[0].date)} → ${formatDay(visiblePoints[visiblePoints.length - 1].date)}`}
            </Text>
            <RangeChips
              options={['1M', '6M', '1Y', 'ALL']}
              value={range}
              onChange={(v) => {
                setRange(v);
                setSelected(null);
              }}
            />

            {/* P&L since the position started, entry as the dashed zero line */}
            <View style={styles.pnlHead}>
              <Label>P&L</Label>
              <Text style={styles.sourceText}>
                {entryAt !== null ? `since ${formatStamp(entryAt)}` : 'all time'}
              </Text>
            </View>
            {pnlSeries.length > 1 ? (
              <>
                <LineChart
                  data={pnlSeries}
                  width={280}
                  height={90}
                  color={pnlSeries[pnlSeries.length - 1] >= 0 ? mc.mint : mc.redSoft}
                  reference={0}
                  referenceColor={mc.textFaint}
                  endDot
                  style={styles.chart}
                />
                <Text style={styles.scrubLabel}>
                  {pnlSeries[pnlSeries.length - 1] >= 0 ? '+' : '−'}
                  {formatCurrency(Math.abs(pnlSeries[pnlSeries.length - 1]))} now
                </Text>
              </>
            ) : (
              <Text style={styles.empty}>Not enough history since entry yet.</Text>
            )}
          </>
        ) : (
          <Text style={styles.empty}>
            {isMF
              ? 'No NAV history found for this fund yet.'
              : 'No market history available right now.'}
          </Text>
        )}
      </Card>

      {/* Monthly invested — real purchase lots, last 12 months, cumulative */}
      {lastMonths.length > 0 ? (
        <Card>
          <View style={styles.rowBetween}>
            <Label>MONTHLY INVESTED</Label>
            <Text style={styles.sourceText}>last 12 months</Text>
          </View>
          {lastMonths.length > 1 ? (
            <>
              <LineChart
                data={monthlySeries}
                width={280}
                height={90}
                color={mc.mint}
                area
                endDot
                style={styles.chart}
              />
              <View style={styles.barsLabels}>
                <Text style={styles.barsLabel}>{lastMonths[0].month}</Text>
                <Text style={styles.barsLabel}>{formatCurrency(monthlySeries[monthlySeries.length - 1])}</Text>
                <Text style={styles.barsLabel}>{lastMonths[lastMonths.length - 1].month}</Text>
              </View>
            </>
          ) : (
            <Text style={styles.empty}>Only one month of purchases so far.</Text>
          )}
        </Card>
      ) : null}

      {/* Position facts */}
      <Card>
        <Label>POSITION</Label>
        <View style={styles.statRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{formatDecimal(holding.avgPrice)}</Text>
            <Label small>AVG COST</Label>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{formatDecimal(holding.currentPrice)}</Text>
            <Label small>{isMF ? 'NAV' : 'LTP'}</Label>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{formatCurrency(cost)}</Text>
            <Label small>INVESTED</Label>
          </View>
        </View>
        {isMF && holding.sipAmount ? (
          <View style={styles.sipRow}>
            <Text style={styles.sipText}>
              SIP {formatCurrency(holding.sipAmount)} · {MF_SIP_DAY}st of every month
            </Text>
          </View>
        ) : null}
        {holding.folio ? <Text style={styles.footnote}>Folio: {holding.folio}</Text> : null}
      </Card>

      {canEdit ? (
        <PressScale
          onPress={() => navigation.navigate('AddEditHolding', { holdingId: holding.id })}
          scale={0.98}
          style={styles.editBtn}
        >
          <Text style={styles.editBtnText}>Edit holding</Text>
        </PressScale>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
  },
  heroValue: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.8,
    color: mc.text,
  },
  pnlPill: {
    borderRadius: mr.badge,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pnlText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroSub: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sourceText: {
    fontSize: 11,
    color: mc.textFaint,
  },
  chart: {
    marginTop: 14,
  },
  loading: {
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubLabel: {
    fontSize: 11,
    color: mc.textDim,
    marginTop: 8,
    marginBottom: 2,
  },
  empty: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 14,
    lineHeight: 18,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 64,
    marginTop: 14,
  },
  pnlHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  barCol: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  bar: {
    borderRadius: 3,
    width: '100%',
  },
  barsLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  barsLabel: {
    fontSize: 10,
    color: mc.textFaint,
  },
  statItem: {
    flex: 1,
    gap: 3,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    backgroundColor: mc.line,
    marginHorizontal: 10,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '500',
    color: mc.text,
  },
  sipRow: {
    marginTop: 12,
  },
  sipText: {
    fontSize: 12,
    color: mc.textDim,
  },
  footnote: {
    fontSize: 11,
    color: mc.textFaint,
    marginTop: 10,
  },
  editBtn: {
    borderRadius: mr.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mc.line,
    paddingVertical: 14,
    alignItems: 'center',
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.textDim,
  },
});
