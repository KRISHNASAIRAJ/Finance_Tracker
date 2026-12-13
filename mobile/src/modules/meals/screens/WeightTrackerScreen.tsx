/**
 * WeightTrackerScreen — Weight logging with SVG trend chart and CRUD entries.
 */

import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
  Alert,
} from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Defs, LinearGradient, Stop, Line, Circle } from 'react-native-svg';
import { tc, ts, tr, card, labelMuted } from '../../../shared/theme/tracend';
import { IS_LIGHT } from '../../../shared/theme/themeMode';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import Entrance from '../../../shared/components/Entrance';
import { MealHeader } from '../components/MealUI';
import { wellBg } from '../mealTheme';
import { useWeightStore, WeightEntry } from '../weightStore';
import { useAuth } from '../../../services/AuthProvider';
import { getTodayDateString } from '../../../shared/istDate';

export default function WeightTrackerScreen() {
  const navigation = useNavigation();
  const entries = useWeightStore((s) => s.entries) || [];
  const addEntry = useWeightStore((s) => s.addEntry);
  const editEntry = useWeightStore((s) => s.editEntry);
  const deleteEntry = useWeightStore((s) => s.deleteEntry);
  const { user } = useAuth();

  const [showAdd, setShowAdd] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(getTodayDateString());
  const [weight, setWeight] = useState('');
  const [note, setNote] = useState('');

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [entries]);

  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const prev = sorted.length > 1 ? sorted[sorted.length - 2] : null;
  const change = latest && prev ? (latest.weightKg - prev.weightKg).toFixed(1) : null;

  // Chart calculations
  const CHART_W = 340;
  const CHART_H = 160;
  const padX = 30;
  const padY = 30;

  const weights = sorted.map((e) => e.weightKg);

  const targetWeight = 65;

  const allVals = targetWeight > 0 ? [...weights, targetWeight] : weights;
  const globalMax = Math.max(...allVals);
  const globalMin = Math.min(...allVals);
  const globalRange = globalMax - globalMin || 1;

  const points = sorted.map((s, i) => {
    const x = padX + (i / Math.max(sorted.length - 1, 1)) * (CHART_W - 2 * padX);
    const y = CHART_H - padY - ((s.weightKg - globalMin) / globalRange) * (CHART_H - 2 * padY);
    return { x, y, label: s.date, value: s.weightKg };
  });

  let pathD = '';
  let fillD = '';
  if (points.length > 1) {
    pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const cpx = points[i].x + (points[i + 1].x - points[i].x) / 2;
      pathD += ` C ${cpx} ${points[i].y}, ${cpx} ${points[i + 1].y}, ${points[i + 1].x} ${points[i + 1].y}`;
    }
    fillD = `${pathD} L ${points[points.length - 1].x} ${CHART_H - padY} L ${points[0].x} ${CHART_H - padY} Z`;
  }

  // Target line Y position
  const targetY = targetWeight > 0
    ? CHART_H - padY - ((targetWeight - globalMin) / globalRange) * (CHART_H - 2 * padY)
    : null;

  const [selectedIndex, ] = useState(points.length > 0 ? points.length - 1 : -1);

  const openAdd = () => {
    setEditingId(null);
    setDate(getTodayDateString());
    setWeight('');
    setNote('');
    setShowAdd(true);
  };

  const openEdit = (entry: WeightEntry) => {
    setEditingId(entry.id);
    setDate(entry.date);
    setWeight(entry.weightKg.toString());
    setNote(entry.notes || '');
    setShowAdd(true);
  };

  const handleSave = () => {
    const w = parseFloat(weight);
    if (!w || w <= 0) {
      Alert.alert('Invalid weight', 'Enter a valid weight in kg.');
      return;
    }

    if (editingId) {
      editEntry(editingId, { date, weightKg: w, notes: note }, user?.id);
    } else {
      addEntry(date, w, note, user?.id);
    }

    setShowAdd(false);
    setEditingId(null);
  };

  return (
    <SafeAreaView style={styles.container}>
      <MealHeader title="Weight tracker" subtitle="Weekly weigh-ins, same time of day" />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Hero — current weight (black widget card in light mode) */}
        {latest && (
          <Entrance index={0}>
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>CURRENT WEIGHT</Text>
            <View style={styles.heroRow}>
              <Text style={styles.heroValue}>{latest.weightKg.toFixed(1)}</Text>
              <Text style={styles.heroUnit}>kg</Text>
            </View>
            {targetWeight > 0 ? (
              <View style={styles.heroProgressTrack}>
                <View
                  style={[
                    styles.heroProgressFill,
                    { width: `${Math.min(100, (latest.weightKg / targetWeight) * 100)}%` },
                  ]}
                />
              </View>
            ) : null}
            <View style={styles.heroMeta}>
              {change && (
                <View style={styles.changeRow}>
                  <Ionicons
                    name={parseFloat(change) >= 0 ? 'trending-up' : 'trending-down'}
                    size={14}
                    color={parseFloat(change) >= 0 ? tc.protein : tc.attention}
                  />
                  <Text style={[styles.changeText, { color: parseFloat(change) >= 0 ? tc.protein : tc.attention }]}>
                    {parseFloat(change) >= 0 ? '+' : ''}{change} kg
                  </Text>
                </View>
              )}
              {targetWeight > 0 && (
                <Text style={styles.targetText}>
                  Target {targetWeight} kg · {(targetWeight - latest.weightKg).toFixed(1)} to go at ~0.4 kg/wk
                </Text>
              )}
            </View>
          </View>
          </Entrance>
        )}

        {/* Chart */}
        {points.length > 1 && (
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>WEIGHT OVER TIME</Text>
            <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
              <Defs>
                <LinearGradient id="wGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={tc.carbs} stopOpacity="0.25" />
                  <Stop offset="100%" stopColor={tc.carbs} stopOpacity="0.0" />
                </LinearGradient>
              </Defs>
              {targetY !== null && (
                <Line
                  x1={padX}
                  y1={targetY}
                  x2={CHART_W - padX}
                  y2={targetY}
                  stroke={tc.protein}
                  strokeWidth="1.5"
                  strokeDasharray="6,4"
                />
              )}
              <Path d={fillD} fill="url(#wGrad)" />
              <Path d={pathD} stroke={tc.carbs} strokeWidth="2.5" fill="none" strokeLinecap="round" />
              {selectedIndex >= 0 && selectedIndex < points.length && (
                <Circle cx={points[selectedIndex].x} cy={points[selectedIndex].y} r="4" fill={tc.carbs} stroke={tc.surface} strokeWidth="1.5" />
              )}
            </Svg>
            {targetY !== null && (
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: tc.protein }]} />
                <Text style={styles.legendText}>Target: {targetWeight} kg</Text>
              </View>
            )}
          </View>
        )}

        {/* Add Button */}
        <TouchableOpacity style={styles.addBtn} onPress={openAdd} activeOpacity={0.85}>
          <Ionicons name="add-circle" size={19} color={tc.onAction} />
          <Text style={styles.addBtnText}>Log weight</Text>
        </TouchableOpacity>

        {/* History */}
        <Text style={styles.sectionTitle}>WEIGHT HISTORY</Text>
        {sorted.length === 0 ? (
          <Text style={styles.emptyText}>No weight entries yet</Text>
        ) : (
          [...sorted].reverse().map((entry) => {
              const bmi = (entry.weightKg / (1.706 * 1.706)).toFixed(1);
            return (
              <TouchableOpacity key={entry.id} style={styles.entryCard} onPress={() => openEdit(entry)} activeOpacity={0.7}>
                <View style={styles.entryIcon}>
                  <Ionicons name="scale-outline" size={18} color={tc.protein} />
                </View>
                <View style={styles.entryInfo}>
                  <Text style={styles.entryDate}>
                    {new Date(entry.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </Text>
                  {entry.notes ? <Text style={styles.entryNote} numberOfLines={1}>{entry.notes}</Text> : null}
                </View>
                <View style={styles.entryStats}>
                  <Text style={styles.entryWeight}>{entry.weightKg.toFixed(1)} kg</Text>
                  <Text style={styles.entryBmi}>BMI {bmi}</Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Add/Edit Modal */}
      <Modal visible={showAdd} transparent animationType="slide" onRequestClose={() => setShowAdd(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>{editingId ? 'Edit Weight' : 'Log Weight'}</Text>

            <Text style={styles.fieldLabel}>Date</Text>
            <TouchableOpacity style={styles.fieldInput} onPress={() => setShowDatePicker(true)} activeOpacity={0.7}>
              <Text style={styles.fieldInputText}>
                {new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
              <Ionicons name="calendar-outline" size={18} color={tc.textSecondary} />
            </TouchableOpacity>

            <Text style={styles.fieldLabel}>Weight (kg)</Text>
            <TextInput
              style={styles.textInput}
              value={weight}
              onChangeText={setWeight}
              placeholder="e.g. 54.5"
              placeholderTextColor={tc.textMuted}
              keyboardType="decimal-pad"
            />

            <Text style={styles.fieldLabel}>Notes</Text>
            <TextInput
              style={styles.textInput}
              value={note}
              onChangeText={setNote}
              placeholder="Optional"
              placeholderTextColor={tc.textMuted}
            />

            {editingId ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={[styles.saveBtn, styles.deleteBtn, { flex: 1 }]}
                  onPress={() => { deleteEntry(editingId, user?.id); setShowAdd(false); }}
                >
                  <Text style={styles.deleteBtnText}>Delete</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.saveBtn, { flex: 1 }]} onPress={handleSave}>
                  <Text style={styles.saveBtnText}>Update</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowAdd(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <CalendarPicker
        visible={showDatePicker}
        selected={new Date(date + 'T12:00:00')}
        onSelect={(d) => {
          setDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
          setShowDatePicker(false);
        }}
        onClose={() => setShowDatePicker(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tc.canvas, paddingTop: STATUS_BAR_TOP_INSET },
  scroll: { padding: ts.gutter, gap: 14, paddingBottom: 40 },

  heroCard: {
    backgroundColor: IS_LIGHT ? tc.cardBlack : tc.surface,
    borderRadius: tr.xl,
    padding: 20,
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: IS_LIGHT ? tc.cardBlack : tc.border,
  },
  heroLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, color: IS_LIGHT ? 'rgba(255,255,255,0.6)' : tc.textMuted },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  heroValue: { fontSize: 42, fontWeight: '800', letterSpacing: -1, color: IS_LIGHT ? '#FFFFFF' : tc.textPrimary },
  heroUnit: { fontSize: 16, fontWeight: '600', color: IS_LIGHT ? 'rgba(255,255,255,0.55)' : tc.textMuted },
  heroProgressTrack: {
    alignSelf: 'stretch',
    height: IS_LIGHT ? 10 : 3,
    borderRadius: 5,
    backgroundColor: IS_LIGHT ? tc.trackOnBlack : tc.surfaceTinted,
    overflow: 'hidden',
    marginTop: 10,
  },
  heroProgressFill: { height: '100%', backgroundColor: tc.protein, borderRadius: 5 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 16, marginTop: 10 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  changeText: { fontSize: 13, fontWeight: '700' },
  targetText: { fontSize: 11, color: IS_LIGHT ? 'rgba(255,255,255,0.6)' : tc.textMuted },

  chartCard: { ...card, padding: 16, gap: 8 },
  chartTitle: { ...labelMuted },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: tc.textMuted },

  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: tc.action,
    paddingVertical: 15,
    borderRadius: tr.lg,
  },
  addBtnText: { fontSize: 15, fontWeight: '700', color: tc.onAction },

  sectionTitle: { ...labelMuted, marginTop: 4 },
  emptyText: { fontSize: 13, color: tc.textMuted, textAlign: 'center', paddingVertical: 20 },

  entryCard: {
    flexDirection: 'row',
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    padding: 12,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    alignItems: 'center',
  },
  entryIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: tc.proteinBg, alignItems: 'center', justifyContent: 'center' },
  entryInfo: { flex: 1, gap: 2 },
  entryDate: { fontSize: 13, fontWeight: '600', color: tc.textPrimary },
  entryNote: { fontSize: 11, color: tc.textMuted },
  entryStats: { alignItems: 'flex-end', gap: 2 },
  entryWeight: { fontSize: 16, fontWeight: '700', color: tc.textPrimary },
  entryBmi: { fontSize: 11, color: tc.textMuted },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: tc.surfaceRaised,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: tc.textPrimary, marginBottom: 8 },
  fieldLabel: { fontSize: 10, fontWeight: '700', color: tc.textMuted, letterSpacing: 0.6, marginBottom: 4, marginTop: 10 },
  fieldInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: wellBg(0.05),
    borderRadius: tr.DEFAULT,
    height: 48,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  fieldInputText: { color: tc.textPrimary, fontSize: 15, fontWeight: '500' },
  textInput: {
    backgroundColor: wellBg(0.05),
    borderRadius: tr.DEFAULT,
    height: 48,
    paddingHorizontal: 14,
    color: tc.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  saveBtn: { backgroundColor: tc.action, paddingVertical: 14, borderRadius: tr.lg, alignItems: 'center', marginTop: 16 },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: tc.onAction },
  deleteBtn: { backgroundColor: tc.attentionDim, borderWidth: StyleSheet.hairlineWidth, borderColor: tc.attention },
  deleteBtnText: { fontSize: 15, fontWeight: '700', color: tc.attention },
  cancelBtn: { alignItems: 'center', paddingVertical: 10, marginTop: 4 },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: tc.textSecondary },
});
