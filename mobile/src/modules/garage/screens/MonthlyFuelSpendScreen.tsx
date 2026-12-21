/**
 * MonthlyFuelSpendScreen — every month of fuel spend for one vehicle,
 * newest first. Opened from Vehicle Reports → Monthly fuel spend → View All.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React from 'react';
import { StyleSheet, Text, View, SafeAreaView, FlatList, TouchableOpacity } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../../shared/theme/colors';
import { spacing, rounded } from '../../../shared/theme/spacing';
import { useGarageStore } from '../store';
import { GarageStackParamList } from '../../../navigation/RootNavigator';

type RouteParams = RouteProp<GarageStackParamList, 'MonthlyFuelSpend'>;

export default function MonthlyFuelSpendScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteParams>();
  const vehicle = route.params?.vehicle;
  const fills = useGarageStore((s) => s.fills);

  const formatCurrency = (paise: number) =>
    `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const monthly = React.useMemo(() => {
    const map: Record<string, { label: string; amount: number }> = {};
    fills
      .filter((f) => !vehicle || f.vehicle === vehicle)
      .forEach((f) => {
        const d = new Date(f.date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!map[key]) {
          map[key] = {
            label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
            amount: 0,
          };
        }
        map[key].amount += f.amount;
      });
    return Object.entries(map)
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [fills, vehicle]);

  const total = monthly.reduce((sum, m) => sum + m.amount, 0);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.appBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.iconButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.logoText}>Fuel Spend</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={monthly}
        keyExtractor={(m) => m.key}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.totalCard}>
            <Text style={styles.totalLabel}>TOTAL · {vehicle || 'ALL VEHICLES'}</Text>
            <Text style={styles.totalValue}>{formatCurrency(total)}</Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="car-outline" size={28} color={colors.outline} />
            <Text style={styles.emptyText}>No fuel fills yet</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{item.label}</Text>
            <Text style={styles.rowValue}>{formatCurrency(item.amount)}</Text>
          </View>
        )}
      />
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onSurface,
  },
  list: {
    padding: spacing.containerPadding,
    gap: 10,
  },
  totalCard: {
    backgroundColor: colors.surface,
    borderRadius: rounded.DEFAULT,
    padding: 16,
    marginBottom: 6,
  },
  totalLabel: {
    fontSize: 11,
    letterSpacing: 1,
    color: colors.onSurfaceVariant,
  },
  totalValue: {
    fontSize: 26,
    fontWeight: '600',
    color: colors.onSurface,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: rounded.DEFAULT,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLabel: {
    fontSize: 14,
    color: colors.onSurface,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
});
