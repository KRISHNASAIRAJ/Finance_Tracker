/**
 * IpoCard — one mainboard IPO row: band, lot, one-lot amount, dates and the
 * decision actions. Black / white / red only, per the Meridian palette.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import { Card, Chip, Label, PressScale } from '../../../shared/components/meridian';
import type { Ipo, IpoStatus } from '../../../services/ipoFeed';
import type { IpoMarket } from '../../../services/ipoMarket';
import { formatIpoDay, formatIpoRupees } from '../reminders';
import type { IpoDecision, IpoDecisionStatus } from '../store';
import type { StrategyVerdict } from '../rulebook';

interface IpoCardProps {
  ipo: Ipo;
  status: IpoStatus;
  today: string;
  decision?: IpoDecision;
  market?: IpoMarket;
  strategy?: StrategyVerdict;
  onOpen: () => void;
  onDecide: (status: IpoDecisionStatus) => void;
  onClear: () => void;
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.meta}>
      <Label small>{label}</Label>
      <Text style={styles.metaValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Action({
  label,
  onPress,
  variant = 'outline',
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost';
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <PressScale
      onPress={onPress}
      scale={0.96}
      style={[
        styles.action,
        variant === 'primary' && styles.actionPrimary,
        variant === 'outline' && styles.actionOutline,
      ]}
      accessibilityLabel={label}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={13}
          color={variant === 'primary' ? mc.white : mc.text}
        />
      ) : null}
      <Text
        style={[
          styles.actionText,
          variant === 'primary' && styles.actionTextPrimary,
          variant === 'ghost' && styles.actionTextGhost,
        ]}
      >
        {label}
      </Text>
    </PressScale>
  );
}

function statusLabel(status: IpoStatus, closesToday: boolean): { text: string; hot: boolean } {
  if (status === 'open') return { text: closesToday ? 'CLOSES TODAY' : 'OPEN', hot: true };
  if (status === 'upcoming') return { text: 'UPCOMING', hot: false };
  if (status === 'awaiting') return { text: 'AWAITING ALLOTMENT', hot: false };
  return { text: 'LISTED', hot: false };
}

export default function IpoCard({ ipo, status, today, decision, market, strategy, onOpen, onDecide, onClear }: IpoCardProps) {
  const badge = statusLabel(status, status === 'open' && ipo.closeDate === today);
  const oneLot = ipo.minInvestmentPaise !== null ? formatIpoRupees(ipo.minInvestmentPaise) : '—';
  const showOutcome = decision?.status === 'applied' && !!ipo.allotmentDate && today >= ipo.allotmentDate;
  const showMarket = status !== 'listed' && !!market && (market.gmp !== null || market.subscription?.total != null);
  const verdict = strategy?.chip ? strategy : null;

  return (
    <Card style={styles.card}>
      <Pressable
        onPress={onOpen}
        accessibilityLabel={`${ipo.name} market details`}
        style={({ pressed }) => (pressed ? styles.pressed : undefined)}
      >
      <View style={styles.topRow}>
        <View style={styles.nameBlock}>
          <Text style={styles.name} numberOfLines={2}>
            {ipo.name}
          </Text>
          <View style={styles.badgeRow}>
            <Text style={styles.board}>MAINBOARD</Text>
            {ipo.symbol ? <Text style={styles.symbol}>{ipo.symbol}</Text> : null}
          </View>
        </View>
        <View style={[styles.status, badge.hot && styles.statusHot]}>
          {badge.hot ? <View style={styles.dot} /> : null}
          <Text style={[styles.statusText, badge.hot && styles.statusTextHot]}>{badge.text}</Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Meta label="PRICE BAND" value={ipo.priceBand || 'TBA'} />
        <Meta label="LOT" value={ipo.lotSize !== null ? `${ipo.lotSize} sh` : 'TBA'} />
        <Meta label="1 LOT" value={oneLot} />
      </View>

      <View style={styles.dateRow}>
        <Ionicons name="calendar-outline" size={12} color={mc.textDim} />
        <Text style={styles.dateText}>
          {formatIpoDay(ipo.openDate)} – {formatIpoDay(ipo.closeDate)}
        </Text>
        <Text style={styles.dateSep}>·</Text>
        <Text style={styles.dateText}>
          Allotment {ipo.allotmentDate ? formatIpoDay(ipo.allotmentDate) : 'TBA'}
        </Text>
      </View>

      {verdict ? (
        <View
          style={[
            styles.verdict,
            verdict.level === 'apply' && styles.verdictApply,
            verdict.level === 'skip' && styles.verdictSkip,
          ]}
        >
          <Ionicons
            name={
              verdict.level === 'apply'
                ? 'checkmark-circle'
                : verdict.level === 'skip'
                  ? 'close-circle'
                  : 'hourglass-outline'
            }
            size={12}
            color={
              verdict.level === 'apply' ? mc.mint : verdict.level === 'skip' ? mc.redSoft : mc.textDim
            }
          />
          <Text
            style={[
              styles.verdictText,
              verdict.level === 'apply' && { color: mc.mint },
              verdict.level === 'skip' && { color: mc.redSoft },
            ]}
          >
            {verdict.chip}
          </Text>
        </View>
      ) : null}

      {showMarket ? (
        <View style={styles.marketRow}>
          <View style={styles.marketItem}>
            <Text style={styles.marketLabel}>GMP</Text>
            <Text style={styles.marketValue}>
              {market!.gmp !== null
                ? `${market!.gmp > 0 ? '+' : ''}₹${market!.gmp.toLocaleString('en-IN')}`
                : '--'}
              {market!.gmpPct !== null
                ? ` (${market!.gmpPct > 0 ? '+' : ''}${market!.gmpPct}%)`
                : ''}
            </Text>
          </View>
          {market!.subscription?.total != null ? (
            <View style={styles.marketItem}>
              <Text style={styles.marketLabel}>SUBSCRIBED</Text>
              <Text style={styles.marketValue}>{market!.subscription.total}×</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={13} color={mc.textGhost} style={styles.marketChevron} />
        </View>
      ) : null}
      </Pressable>

      <View style={styles.actions}>
        {!decision ? (
          <>
            <Action label="Applied · 1 lot" variant="primary" icon="checkmark" onPress={() => onDecide('applied')} />
            <Action label="Not interested" variant="ghost" onPress={() => onDecide('not_interested')} />
          </>
        ) : null}

        {decision?.status === 'applied' ? (
          <>
            <Chip variant="solid" color={mc.red} icon="checkmark">
              APPLIED · 1 LOT
            </Chip>
            {showOutcome ? (
              <>
                <Action label="Allotted" variant="primary" onPress={() => onDecide('allotted')} />
                <Action label="Not allotted" onPress={() => onDecide('not_allotted')} />
              </>
            ) : (
              <Action label="Undo" variant="ghost" onPress={onClear} />
            )}
          </>
        ) : null}

        {decision?.status === 'not_interested' ? (
          <>
            <Chip variant="plain" icon="close">NOT INTERESTED</Chip>
            <Action label="Undo" variant="ghost" onPress={onClear} />
          </>
        ) : null}

        {decision?.status === 'allotted' || decision?.status === 'not_allotted' ? (
          <>
            <Chip variant="plain" icon={decision.status === 'allotted' ? 'checkmark' : 'close'}>
              {decision.status === 'allotted' ? 'ALLOTTED' : 'NOT ALLOTTED'}
            </Chip>
            <Action label="Reset" variant="ghost" onPress={onClear} />
          </>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  nameBlock: {
    flex: 1,
    gap: 5,
  },
  name: {
    fontSize: 15,
    fontWeight: '500',
    color: mc.text,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  board: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.8,
    color: mc.red,
  },
  symbol: {
    fontSize: 10,
    color: mc.textDim,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: mr.tag,
    backgroundColor: mc.raised,
  },
  statusHot: {
    backgroundColor: mc.redDim,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: mc.red,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: mc.textDim,
  },
  statusTextHot: {
    color: mc.redSoft,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 8,
  },
  meta: {
    flex: 1,
    gap: 3,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '500',
    color: mc.text,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 11,
    color: mc.textDim,
  },
  dateSep: {
    fontSize: 11,
    color: mc.textGhost,
  },
  verdict: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: mr.tag,
    backgroundColor: mc.raised,
  },
  verdictApply: {
    backgroundColor: mc.mintDim,
  },
  verdictSkip: {
    backgroundColor: mc.redDim,
  },
  verdictText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: mc.textDim,
  },
  pressed: {
    opacity: 0.7,
  },
  marketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.lineSoft,
  },
  marketItem: {
    gap: 2,
  },
  marketLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.8,
    color: mc.textDim,
  },
  marketValue: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.redSoft,
  },
  marketChevron: {
    marginLeft: 'auto',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: mr.chip,
  },
  actionPrimary: {
    backgroundColor: mc.red,
  },
  actionOutline: {
    borderWidth: 1,
    borderColor: mc.lineSoft,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
    color: mc.text,
  },
  actionTextPrimary: {
    color: mc.white,
  },
  actionTextGhost: {
    color: mc.textDim,
    fontWeight: '500',
  },
});
