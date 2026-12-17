/**
 * WatchlistScreen — symbols you follow without owning them.
 *
 * Quotes come from refresh-portfolio-prices (Yahoo, via the same free feed as
 * the holdings) on open and on demand; nothing is written to the database.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../../shared/theme/colors';
import { spacing, rounded } from '../../../shared/theme/spacing';
import { supabase } from '../../../services/supabaseClient';
import { useInvestmentsStore } from '../store';

const formatCurrency = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function WatchlistScreen() {
  const navigation = useNavigation();
  const watchlist = useInvestmentsStore((s) => s.watchlist);
  const addToWatchlist = useInvestmentsStore((s) => s.addToWatchlist);
  const removeFromWatchlist = useInvestmentsStore((s) => s.removeFromWatchlist);
  const setWatchlistQuotes = useInvestmentsStore((s) => s.setWatchlistQuotes);

  const [symbol, setSymbol] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    const symbols = useInvestmentsStore.getState().watchlist.map((w) => w.symbol);
    if (symbols.length === 0) return;
    setRefreshing(true);
    try {
      const { data, error } = await supabase.functions.invoke('refresh-portfolio-prices', {
        body: { symbols },
        timeout: 30_000,
      });
      if (!error && Array.isArray(data?.watchlist)) {
        setWatchlistQuotes(data.watchlist);
      }
    } catch {
      // Offline or the feed is down: keep the last quotes on screen.
    } finally {
      setRefreshing(false);
    }
  }, [setWatchlistQuotes]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const add = () => {
    if (!symbol.trim()) return;
    addToWatchlist(symbol);
    setSymbol('');
    void refresh();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.appBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.logoText}>Watchlist</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh prices" style={styles.iconButton} onPress={() => void refresh()} disabled={refreshing}>
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="refresh" size={22} color={colors.primary} />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.addRow}>
          <TextInput
            style={styles.addInput}
            value={symbol}
            onChangeText={setSymbol}
            placeholder="Symbol, e.g. TCS"
            placeholderTextColor={colors.outline}
            autoCapitalize="characters"
            returnKeyType="done"
            onSubmitEditing={add}
          />
          <TouchableOpacity
            style={[styles.addBtn, !symbol.trim() && styles.addBtnOff]}
            onPress={add}
            disabled={!symbol.trim()}
            accessibilityLabel="Add symbol"
          >
            <Ionicons name="add" size={22} color={colors.onAction} />
          </TouchableOpacity>
        </View>

        {watchlist.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="star-outline" size={40} color={colors.outline} />
            <Text style={styles.emptyText}>Follow a stock to see it here</Text>
          </View>
        ) : (
          <View style={styles.listCard}>
            {watchlist.map((w) => {
              const change = w.price != null && w.prevClose != null ? w.price - w.prevClose : null;
              const pct =
                change != null && w.prevClose ? (change / w.prevClose) * 100 : null;
              const up = (change ?? 0) >= 0;
              return (
                <View key={w.id} style={styles.row}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowSymbol}>{w.symbol}</Text>
                    {w.name ? <Text style={styles.rowName} numberOfLines={1}>{w.name}</Text> : null}
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={styles.rowPrice}>
                      {w.price != null ? formatCurrency(w.price) : '—'}
                    </Text>
                    {change != null && pct != null ? (
                      <Text style={[styles.rowChange, { color: up ? colors.success : colors.error }]}>
                        {up ? '+' : '−'}{formatCurrency(Math.abs(change))} ({up ? '+' : ''}{pct.toFixed(2)}%)
                      </Text>
                    ) : (
                      <Text style={styles.rowChange}>Last: {w.updatedAt ? 'saved' : 'no quote'}</Text>
                    )}
                  </View>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => removeFromWatchlist(w.id)}
                    accessibilityLabel={`Remove ${w.symbol}`}
                  >
                    <Ionicons name="close" size={18} color={colors.outline} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
        <Text style={styles.hint}>Quotes refresh when you open this screen.</Text>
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
  },
  iconButton: { padding: 8, borderRadius: rounded.full },
  logoText: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  scrollContent: {
    padding: spacing.containerPadding,
    gap: spacing.stackGapLg,
    paddingBottom: 40,
  },
  addRow: { flexDirection: 'row', gap: 10 },
  addInput: {
    flex: 1,
    height: 48,
    borderRadius: rounded.DEFAULT,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    color: colors.onSurface,
    fontSize: 15,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  addBtn: {
    width: 48,
    height: 48,
    borderRadius: rounded.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnOff: { opacity: 0.4 },
  emptyState: { padding: 40, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 14, color: colors.onSurfaceVariant },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: rounded.xl,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.cardPadding,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowSymbol: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  rowName: { fontSize: 11.5, color: colors.onSurfaceVariant, marginTop: 2 },
  rowRight: { alignItems: 'flex-end' },
  rowPrice: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  rowChange: { fontSize: 11, fontWeight: '600', color: colors.onSurfaceVariant, marginTop: 3 },
  removeBtn: { padding: 6 },
  hint: { fontSize: 11, color: colors.outline, textAlign: 'center' },
});
