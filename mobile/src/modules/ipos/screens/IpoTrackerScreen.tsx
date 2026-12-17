/**
 * IpoTrackerScreen — the mainboard IPO calendar with one-lot decisions.
 *
 * The list is auto-fed (never typed), SME issues are excluded, and reminders
 * are armed by notificationService from the same data. Black / white / red
 * only, matching the Meridian palette.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import { EmptyState, Label, PressScale, Screen, TopBar } from '../../../shared/components/meridian';
import { ipoStatusOf, todayIst, type Ipo, type IpoStatus } from '../../../services/ipoFeed';
import { useAuth } from '../../../services/AuthProvider';
import { useIpoStore } from '../store';
import { useIpoFeed } from '../hooks/useIpoFeed';
import { useIpoSync } from '../hooks/useIpoSync';
import { RULEBOOK, GMP_MIN_PCT, QIB_MIN_TIMES, ipoStrategyVerdict } from '../rulebook';
import IpoCard from '../components/IpoCard';
import IpoDetailSheet from '../components/IpoDetailSheet';

type Filter = 'active' | 'applied' | 'ignored';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'active', label: 'Active' },
  { key: 'applied', label: 'Applied' },
  { key: 'ignored', label: 'Ignored' },
];

const STATUS_ORDER: Record<IpoStatus, number> = { open: 0, upcoming: 1, awaiting: 2, listed: 3 };

function groupTitle(status: IpoStatus): string {
  if (status === 'open') return 'OPEN NOW';
  if (status === 'upcoming') return 'UPCOMING';
  if (status === 'awaiting') return 'AWAITING ALLOTMENT';
  return 'LISTED';
}

export default function IpoTrackerScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { feed, market, refreshing, marketRefreshing, error, refresh, refreshMarket } = useIpoFeed();
  useIpoSync();

  const decisions = useIpoStore((s) => s.decisions);
  const setDecision = useIpoStore((s) => s.setDecision);
  const clearDecision = useIpoStore((s) => s.clearDecision);

  const [filter, setFilter] = useState<Filter>('active');
  const [detail, setDetail] = useState<Ipo | null>(null);
  const [rulebookVisible, setRulebookVisible] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const today = todayIst();

  // Re-read GMP / subscription every time the tab gains focus (60 s TTL).
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      refreshMarket().catch(() => {});
    }, [refreshMarket]),
  );

  // Rule verdict per IPO: only shows on the closing day (mainboard only).
  const verdicts = useMemo(
    () =>
      Object.fromEntries(
        feed.map((ipo) => [ipo.id, ipoStrategyVerdict(ipo, market[ipo.id], now)]),
      ),
    [feed, market, now],
  );

  const rows = useMemo(() => {
    const withStatus = feed.map((ipo) => ({ ipo, status: ipoStatusOf(ipo, today) }));
    const kept = withStatus.filter(({ ipo, status }) => {
      const decision = decisions[ipo.id];
      if (filter === 'active') {
        return !decision && status !== 'listed';
      }
      if (filter === 'applied') {
        return (
          decision?.status === 'applied' ||
          decision?.status === 'allotted' ||
          decision?.status === 'not_allotted'
        );
      }
      return decision?.status === 'not_interested';
    });
    kept.sort((a, b) => {
      const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (byStatus !== 0) return byStatus;
      // Within a stage: nearest deadline first.
      const aDate = a.status === 'upcoming' ? a.ipo.openDate : a.ipo.closeDate;
      const bDate = b.status === 'upcoming' ? b.ipo.openDate : b.ipo.closeDate;
      return aDate.localeCompare(bDate);
    });
    return kept;
  }, [feed, decisions, filter, today]);

  const groups = useMemo(() => {
    const out: Array<{ status: IpoStatus; items: Ipo[] }> = [];
    for (const row of rows) {
      const last = out[out.length - 1];
      if (last && last.status === row.status) last.items.push(row.ipo);
      else out.push({ status: row.status, items: [row.ipo] });
    }
    return out;
  }, [rows]);

  const openCount = feed.filter((ipo) => ipoStatusOf(ipo, today) === 'open').length;

  // Till date, from every stored decision (the feed drops old IPOs, the
  // decisions stay): applications made and allotments received.
  const appliedCount = useMemo(
    () =>
      Object.values(decisions).filter(
        (d) => d.status === 'applied' || d.status === 'allotted' || d.status === 'not_allotted',
      ).length,
    [decisions],
  );
  const allottedCount = useMemo(
    () => Object.values(decisions).filter((d) => d.status === 'allotted').length,
    [decisions],
  );

  return (
    <Screen>
      <TopBar
        title="IPOs"
        subtitle={`${openCount} open · mainboard · 1 lot`}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.headerActions}>
            <PressScale
              onPress={() => setRulebookVisible(true)}
              scale={0.9}
              style={styles.refresh}
              accessibilityLabel="IPO strategy rulebook"
            >
              <Ionicons name="book-outline" size={16} color={mc.textDim} />
            </PressScale>
            <PressScale
              onPress={() => {
                setNow(new Date());
                refresh(true).catch(() => {});
                refreshMarket(true).catch(() => {});
              }}
              scale={0.9}
              style={styles.refresh}
              accessibilityLabel="Refresh IPO list"
            >
              <Ionicons
                name={refreshing || marketRefreshing ? 'sync' : 'refresh'}
                size={16}
                color={refreshing || marketRefreshing ? mc.red : mc.textDim}
              />
            </PressScale>
          </View>
        }
      />

      <View style={styles.filters}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <PressScale
              key={f.key}
              onPress={() => setFilter(f.key)}
              scale={0.96}
              style={[styles.filter, active && styles.filterActive]}
              accessibilityLabel={`Show ${f.label} IPOs`}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{f.label}</Text>
            </PressScale>
          );
        })}
      </View>

      {appliedCount > 0 ? (
        <View style={styles.statsRow}>
          <Ionicons name="stats-chart-outline" size={12} color={mc.textFaint} />
          <Text style={styles.statsText}>
            Till date · applied {appliedCount} · allotted {allottedCount}
          </Text>
        </View>
      ) : null}

      {error && feed.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load the IPO list"
          subtitle="Check your connection and retry."
        >
          <PressScale onPress={() => refresh(true)} scale={0.96} style={styles.retry}>
            <Text style={styles.retryText}>Retry</Text>
          </PressScale>
        </EmptyState>
      ) : null}

      {!error && feed.length === 0 && !refreshing ? (
        <EmptyState
          icon="calendar-outline"
          title="No mainboard IPOs in the window"
          subtitle="New issues appear here automatically."
        />
      ) : null}

      {groups.map((group) => (
        <View key={group.status} style={styles.section}>
          <Label>{groupTitle(group.status)}</Label>
          {group.items.map((ipo) => (
            <IpoCard
              key={ipo.id}
              ipo={ipo}
              status={ipoStatusOf(ipo, today)}
              today={today}
              decision={decisions[ipo.id]}
              market={market[ipo.id]}
              strategy={verdicts[ipo.id]}
              onOpen={() => setDetail(ipo)}
              onDecide={(status) => setDecision(ipo, status, user?.id)}
              onClear={() => clearDecision(ipo.id, user?.id)}
            />
          ))}
        </View>
      ))}

      {rows.length === 0 && feed.length > 0 ? (
        <EmptyState
          icon="checkmark-done-outline"
          title={filter === 'active' ? 'Nothing pending' : 'Nothing here yet'}
          subtitle={
            filter === 'active'
              ? 'Every listed IPO has a decision.'
              : 'Decisions you make show up in this tab.'
          }
        />
      ) : null}

      <PressScale
        onPress={() => Linking.openURL('https://rahulgokhale.in').catch(() => {})}
        scale={0.98}
        style={styles.credit}
      >
        <Text style={styles.creditText}>
          IPO data: rahulgokhale.in · NSE / BSE / SEBI filings · GMP & subscription: investorgain.com
        </Text>
      </PressScale>

      <Modal
        visible={rulebookVisible}
        transparent
        animationType="none"
        onRequestClose={() => setRulebookVisible(false)}
      >
        <Pressable style={styles.rulebookBackdrop} onPress={() => setRulebookVisible(false)}>
          <Pressable style={styles.rulebookCard} onPress={() => {}}>
            <View style={styles.rulebookHeader}>
              <Ionicons name="book-outline" size={16} color={mc.redSoft} />
              <Text style={styles.rulebookTitle}>{RULEBOOK.title}</Text>
              <PressScale
                onPress={() => setRulebookVisible(false)}
                scale={0.9}
                accessibilityLabel="Close rulebook"
              >
                <Ionicons name="close" size={18} color={mc.textDim} />
              </PressScale>
            </View>
            <Text style={styles.rulebookSummary}>{RULEBOOK.summary}</Text>
            <ScrollView style={styles.rulebookScroll} showsVerticalScrollIndicator={false}>
              {RULEBOOK.sections.map((section) => (
                <View key={section.heading} style={styles.rulebookSection}>
                  <Label small>{section.heading}</Label>
                  {section.lines.map((line) => (
                    <View key={line} style={styles.rulebookLine}>
                      <View style={styles.rulebookDot} />
                      <Text style={styles.rulebookText}>{line}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
            <Text style={styles.rulebookFoot}>
              GMP &gt; {GMP_MIN_PCT}% · QIB &gt; {QIB_MIN_TIMES}×
            </Text>
          </Pressable>
        </Pressable>
      </Modal>

      <IpoDetailSheet
        ipo={detail}
        status={detail ? ipoStatusOf(detail, today) : 'open'}
        market={detail ? market[detail.id] : undefined}
        refreshing={marketRefreshing}
        onRefresh={() => {
          refreshMarket(true).catch(() => {});
        }}
        onClose={() => setDetail(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  refresh: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -6,
    marginBottom: 14,
  },
  statsText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: mc.textDim,
  },
  filter: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: mr.chip,
    backgroundColor: mc.raised,
  },
  filterActive: {
    backgroundColor: mc.red,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.textDim,
  },
  filterTextActive: {
    color: mc.white,
  },
  section: {
    gap: 10,
    marginBottom: 18,
  },
  retry: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: mr.chip,
    backgroundColor: mc.red,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.white,
  },
  credit: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  creditText: {
    fontSize: 10,
    color: mc.textGhost,
  },
  rulebookBackdrop: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'center',
    padding: 22,
  },
  rulebookCard: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    padding: 18,
    maxHeight: '78%',
    gap: 10,
  },
  rulebookHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rulebookTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: mc.text,
  },
  rulebookSummary: {
    fontSize: 12,
    lineHeight: 18,
    color: mc.textDim,
  },
  rulebookScroll: {
    marginTop: 2,
  },
  rulebookSection: {
    gap: 6,
    marginTop: 10,
  },
  rulebookLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  rulebookDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: mc.redSoft,
    marginTop: 7,
  },
  rulebookText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: mc.text,
  },
  rulebookFoot: {
    fontSize: 10,
    color: mc.textGhost,
    textAlign: 'center',
    marginTop: 6,
  },
});
