/**
 * CareerTrackerScreen — career milestones as a year-grouped timeline.
 *
 * The old "trajectory" line (cumulative +1/−1 per event) read as noise; a
 * three-stat summary (moves up / flat / setbacks) plus a timeline grouped by
 * year says the same thing in a way you can actually scan. Tap a card to
 * edit, long-press to delete.
 */

import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../../shared/theme/colors';
import { spacing, rounded } from '../../../shared/theme/spacing';
import { useCareerStore, type CareerEvent } from '../store';
import { useAuth } from '../../../services/AuthProvider';

type NavProp = NativeStackNavigationProp<any>;

const TYPE_CONFIG: Record<CareerEvent['type'], { color: string; label: string; icon: string }> = {
  up: { color: colors.success, label: 'Move up', icon: 'trending-up' },
  down: { color: colors.error, label: 'Setback', icon: 'trending-down' },
  balance: { color: colors.secondary, label: 'Flat', icon: 'remove' },
};

export default function CareerTrackerScreen() {
  const navigation = useNavigation<NavProp>();
  const { events, deleteEvent } = useCareerStore();
  const { user } = useAuth();

  const promptDelete = (eventId: string, eventName: string) => {
    Alert.alert('Delete Event', `Remove "${eventName}" from your career timeline?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteEvent(eventId, user?.id) },
    ]);
  };

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  const counts = useMemo(
    () => ({
      up: events.filter((e) => e.type === 'up').length,
      flat: events.filter((e) => e.type === 'balance').length,
      down: events.filter((e) => e.type === 'down').length,
    }),
    [events],
  );

  // Newest year first; inside a year, newest event first.
  const byYear = useMemo(() => {
    const groups = new Map<string, CareerEvent[]>();
    [...events]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .forEach((e) => {
        const year = String(new Date(e.date).getFullYear());
        groups.set(year, [...(groups.get(year) ?? []), e]);
      });
    return [...groups.entries()];
  }, [events]);

  const latest = events.length
    ? [...events].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
    : null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.appBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.appBarTitle}>Career</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add career event"
          style={styles.iconBtn}
          onPress={() => navigation.navigate('AddCareerEvent' as any)}
        >
          <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {events.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="briefcase-outline" size={34} color={colors.outline} />
            <Text style={styles.emptyTitle}>No milestones yet</Text>
            <Text style={styles.emptySub}>Add your first career event to start the timeline.</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('AddCareerEvent' as any)} activeOpacity={0.85}>
              <Text style={styles.emptyBtnText}>Add event</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Summary: three plain counts instead of a cryptic line */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryValue, { color: colors.success }]}>{counts.up}</Text>
                  <Text style={styles.summaryLabel}>UP</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryValue, { color: colors.secondary }]}>{counts.flat}</Text>
                  <Text style={styles.summaryLabel}>FLAT</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryValue, { color: colors.error }]}>{counts.down}</Text>
                  <Text style={styles.summaryLabel}>SETBACKS</Text>
                </View>
              </View>
              {latest ? (
                <Text style={styles.summaryLatest} numberOfLines={1}>
                  Latest · {latest.name} · {formatDate(latest.date)}
                </Text>
              ) : null}
            </View>

            {byYear.map(([year, yearEvents]) => (
              <View key={year} style={styles.yearBlock}>
                <Text style={styles.yearLabel}>{year}</Text>
                {yearEvents.map((evt, i) => {
                  const cfg = TYPE_CONFIG[evt.type] ?? TYPE_CONFIG.balance;
                  return (
                    <View key={evt.id} style={styles.eventRow}>
                      <View style={styles.timelineLine}>
                        <View style={[styles.dot, { backgroundColor: cfg.color }]} />
                        {i < yearEvents.length - 1 && <View style={styles.connector} />}
                      </View>
                      <TouchableOpacity
                        style={styles.eventCard}
                        onPress={() => navigation.navigate('AddCareerEvent' as any, { eventId: evt.id })}
                        onLongPress={() => promptDelete(evt.id, evt.name)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.eventHeader}>
                          <Text style={styles.eventName} numberOfLines={1}>{evt.name}</Text>
                          <View style={[styles.typeChip, { backgroundColor: `${cfg.color}1A` }]}>
                            <Ionicons name={cfg.icon as any} size={11} color={cfg.color} />
                            <Text style={[styles.typeChipText, { color: cfg.color }]}>{cfg.label}</Text>
                          </View>
                        </View>
                        <Text style={styles.eventDate}>{formatDate(evt.date)}</Text>
                        {evt.notes ? (
                          <Text style={styles.eventNotes} numberOfLines={2}>{evt.notes}</Text>
                        ) : null}
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            ))}
          </>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  appBarTitle: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  iconBtn: { padding: 8, borderRadius: rounded.full },
  scroll: { padding: spacing.containerPadding, gap: 14, paddingBottom: 40 },

  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: rounded.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center' },
  summaryCell: { flex: 1, alignItems: 'center', gap: 3 },
  summaryValue: { fontSize: 24, fontWeight: '700' },
  summaryLabel: { fontSize: 10, letterSpacing: 1, color: colors.onSurfaceVariant, fontWeight: '600' },
  summaryDivider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: colors.border },
  summaryLatest: { fontSize: 11, color: colors.onSurfaceVariant, textAlign: 'center' },

  yearBlock: { gap: 0 },
  yearLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: colors.onSurfaceVariant,
    marginBottom: 8,
    marginLeft: 2,
  },
  eventRow: { flexDirection: 'row', gap: 10 },
  timelineLine: { alignItems: 'center', width: 20 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 16 },
  connector: { width: 2, flex: 1, backgroundColor: colors.border, marginVertical: 2 },
  eventCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: rounded.DEFAULT,
    padding: 12,
    gap: 5,
    marginBottom: 10,
  },
  eventHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  eventName: { fontSize: 14, fontWeight: '600', color: colors.onSurface, flex: 1 },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: rounded.full,
  },
  typeChipText: { fontSize: 10, fontWeight: '700' },
  eventDate: { fontSize: 11, color: colors.onSurfaceVariant },
  eventNotes: { fontSize: 12, color: colors.onSurfaceVariant, lineHeight: 16 },

  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: rounded.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.onSurface },
  emptySub: { fontSize: 12, color: colors.onSurfaceVariant, textAlign: 'center' },
  emptyBtn: {
    marginTop: 8,
    backgroundColor: colors.primaryContainer,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: rounded.DEFAULT,
  },
  emptyBtnText: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
});
