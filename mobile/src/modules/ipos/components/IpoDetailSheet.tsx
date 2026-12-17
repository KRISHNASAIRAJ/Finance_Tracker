/**
 * IpoDetailSheet — the tapped IPO's live GMP and category-wise subscription,
 * as of the last exchange refresh. Black / white / red only.
 */

import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import { Label, PressScale } from '../../../shared/components/meridian';
import type { Ipo, IpoStatus } from '../../../services/ipoFeed';
import type { IpoMarket } from '../../../services/ipoMarket';

interface IpoDetailSheetProps {
  ipo: Ipo | null;
  status: IpoStatus;
  market?: IpoMarket;
  /** True while a forced GMP / subscription refresh is running. */
  refreshing?: boolean;
  /** Re-fetch this issue's GMP / subscription right now. */
  onRefresh?: () => void;
  onClose: () => void;
}

function times(v: number | null | undefined): string {
  return v === null || v === undefined ? '--' : `${v}×`;
}

function statusText(status: IpoStatus): string {
  if (status === 'open') return 'OPEN';
  if (status === 'upcoming') return 'UPCOMING';
  if (status === 'awaiting') return 'AWAITING ALLOTMENT';
  return 'LISTED';
}

function SubRow({ label, value, strong }: { label: string; value: number | null; strong?: boolean }) {
  return (
    <View style={styles.subRow}>
      <Text style={[styles.subLabel, strong && styles.subLabelStrong]}>{label}</Text>
      <Text style={[styles.subValue, strong && styles.subValueStrong]}>{times(value)}</Text>
    </View>
  );
}

export default function IpoDetailSheet({ ipo, status, market, refreshing, onRefresh, onClose }: IpoDetailSheetProps) {
  const subscription = market?.subscription ?? null;
  const hasMarket = !!market && (market.gmp !== null || !!subscription);

  return (
    <Modal visible={!!ipo} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close details" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.name}>{ipo?.name ?? ''}</Text>
                <Text style={styles.meta}>
                  MAINBOARD{ipo?.symbol ? ` · ${ipo.symbol}` : ''} · {statusText(status)}
                </Text>
              </View>
              <View style={styles.headerActions}>
                <PressScale
                  onPress={onRefresh}
                  scale={0.9}
                  style={styles.close}
                  disabled={refreshing || !onRefresh}
                  accessibilityLabel="Refresh GMP and subscription"
                >
                  <Ionicons
                    name={refreshing ? 'sync' : 'refresh'}
                    size={16}
                    color={refreshing ? mc.red : mc.textDim}
                  />
                </PressScale>
                <PressScale onPress={onClose} scale={0.9} style={styles.close} accessibilityLabel="Close">
                  <Ionicons name="close" size={16} color={mc.textDim} />
                </PressScale>
              </View>
            </View>

            {market && market.gmp !== null ? (
              <View style={styles.gmpBlock}>
                <Label small>GREY MARKET PREMIUM</Label>
                <View style={styles.gmpValueRow}>
                  <Text style={styles.gmpValue}>
                    {market.gmp > 0 ? '+' : ''}₹{market.gmp.toLocaleString('en-IN')}
                  </Text>
                  {market.gmpPct !== null ? (
                    <Text style={styles.gmpPct}>
                      {market.gmpPct > 0 ? '+' : ''}
                      {market.gmpPct}%
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.gmpNote}>
                  over the upper price band
                  {market.gmpUpdatedAt ? ` · updated ${market.gmpUpdatedAt}` : ''}
                </Text>
              </View>
            ) : null}

            {subscription ? (
              <View style={styles.subBlock}>
                <View style={styles.subHeader}>
                  <Label small>SUBSCRIPTION</Label>
                  {subscription.asOf ? (
                    <Text style={styles.asOf}>as of {subscription.asOf}</Text>
                  ) : null}
                </View>
                <SubRow label="Total" value={subscription.total} strong />
                <View style={styles.divider} />
                <SubRow label="QIB" value={subscription.qib} />
                <SubRow label="NII" value={subscription.nii} />
                <SubRow label="S-HNI" value={subscription.shni} />
                <SubRow label="B-HNI" value={subscription.bhni} />
                <SubRow label="Retail" value={subscription.retail} />
              </View>
            ) : null}

            {!hasMarket ? (
              <Text style={styles.empty}>
                No live GMP or subscription figures for this issue yet.
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    maxHeight: '80%',
    backgroundColor: mc.card,
    borderTopLeftRadius: mr.card,
    borderTopRightRadius: mr.card,
    paddingTop: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: mc.lineSoft,
    marginBottom: 10,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: mc.text,
  },
  meta: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.7,
    color: mc.textDim,
  },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  gmpBlock: {
    gap: 4,
    padding: 14,
    borderRadius: mr.row,
    backgroundColor: mc.redDim,
  },
  gmpValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  gmpValue: {
    fontSize: 24,
    fontWeight: '700',
    color: mc.text,
  },
  gmpPct: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.redSoft,
  },
  gmpNote: {
    fontSize: 11,
    color: mc.textDim,
  },
  subBlock: {
    gap: 8,
    padding: 14,
    borderRadius: mr.row,
    backgroundColor: mc.raised,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  asOf: {
    fontSize: 10,
    color: mc.textDim,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  subLabel: {
    fontSize: 12,
    color: mc.textDim,
  },
  subLabelStrong: {
    fontWeight: '700',
    color: mc.text,
  },
  subValue: {
    fontSize: 12,
    fontWeight: '500',
    color: mc.textDim,
    fontVariant: ['tabular-nums'],
  },
  subValueStrong: {
    fontSize: 16,
    fontWeight: '700',
    color: mc.redSoft,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: mc.lineSoft,
    marginVertical: 4,
  },
  empty: {
    fontSize: 12,
    color: mc.textDim,
  },
});
