/**
 * MealLoggerScreen — Daily meal logging with macro tracking, calendar picker, and AI suggestions.
 */

import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useState, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Platform,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Path, Circle, Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { useMealStore, MealLogEntry } from '../store';
import { getTodayDateString, addDays, isToday,  formatDateFull } from '../../../shared/istDate';
import { supabase } from '../../../services/supabaseClient';
import { scheduleMealReminders, checkMealReminderNotifications, requestNotificationPermissions } from '../../../services/dietNotifications';
import { useFinanceStore } from '../../finance/store';
import { tc, ts, tr, card, labelMuted, macroDot } from '../../../shared/theme/tracend';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import DraggableFab from '../../../shared/components/DraggableFab';
import BellToggle from '../../../shared/components/meridian/BellToggle';
import { ox } from '../../../shared/theme/meridian';
import Entrance from '../../../shared/components/Entrance';
import { IS_LIGHT } from '../../../shared/theme/themeMode';
import { MEAL_META, MEAL_TYPES, MealHeader, MealTypeSelector, type MealType } from '../components/MealUI';
import SwipeableMealRow from '../components/SwipeableMealRow';
import { Ring } from '../../../shared/components/meridian';
import { wellBg } from '../mealTheme';

export default function MealLoggerScreen() {
  const navigation = useNavigation();
  const entries = useMealStore((s) => s.entries) || [];
  const deleteEntry = useMealStore((s) => s.deleteEntry);
  const dailyCalorieTarget = useMealStore((s) => s.dailyCalorieTarget) || 0;
  const dailyProteinTarget = useMealStore((s) => s.dailyProteinTarget) || 0;
  const dailyCarbsTarget = useMealStore((s) => s.dailyCarbsTarget) || 0;
  const dailyFatTarget = useMealStore((s) => s.dailyFatTarget) || 0;
  const dailyWaterTarget = useMealStore((s) => s.dailyWaterTarget) || 0;
  const setTargets = useMealStore((s) => s.setTargets);
  const mealRemindersEnabled = useMealStore((s) => s.mealRemindersEnabled !== false);
  const setMealRemindersEnabled = useMealStore((s) => s.setMealRemindersEnabled);
  const addNotification = useFinanceStore((s) => s.addNotification);

  useFocusEffect(
    useCallback(() => {
      requestNotificationPermissions();
      // Meal reminders are scheduled once at app boot; re-scheduling on
      // every focus caused cancel-all + reschedule churn and duplicate pops.
      const todayEntries = entries.filter((e) => e.date.slice(0, 10) === getTodayDateString());
      const loggedTypes = new Set(todayEntries.map((e) => e.mealType));
      checkMealReminderNotifications(addNotification, loggedTypes);
    }, [entries, addNotification])
  );

  const handleToggleMealReminders = (enabled: boolean) => {
    setMealRemindersEnabled(enabled);
    scheduleMealReminders();
  };

  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [showLogOptions, setShowLogOptions] = useState(false);
  const [logMealType, setLogMealType] = useState<MealType>(() => {
    const h = new Date().getHours();
    if (h < 11) return 'breakfast';
    if (h < 17) return 'lunch';
    if (h < 20) return 'snack';
    return 'dinner';
  });
  const [showTargets, setShowTargets] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [reportGenerating, setReportGenerating] = useState(false);
  const [dailyReport, setDailyReport] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [targetCal, setTargetCal] = useState(dailyCalorieTarget.toString());
  const [targetProt, setTargetProt] = useState(dailyProteinTarget.toString());
  const [targetCarbs, setTargetCarbs] = useState(dailyCarbsTarget.toString());
  const [targetFat, setTargetFat] = useState(dailyFatTarget.toString());
  const [targetWater, setTargetWater] = useState(dailyWaterTarget.toString());

  const dateIsToday = isToday(selectedDate);

  const selectedDateEntries = useMemo(
    () => (Array.isArray(entries) ? entries.filter((e) => e.date.slice(0, 10) === selectedDate) : []),
    [entries, selectedDate]
  );

  const selectedDateTotals = useMemo(
    () => selectedDateEntries.reduce((acc, e) => {
      for (const item of e.items) {
        acc.calories += item.calories || 0;
        acc.protein += item.protein || 0;
        acc.carbs += item.carbs || 0;
        acc.fat += item.fat || 0;
      }
      return acc;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 }),
    [selectedDateEntries]
  );

  const calPercent = dailyCalorieTarget > 0 ? Math.min(100, (selectedDateTotals.calories / dailyCalorieTarget) * 100) : 0;

  const remainingCal = Math.max(0, dailyCalorieTarget - selectedDateTotals.calories);
  const remainingProt = Math.max(0, dailyProteinTarget - selectedDateTotals.protein);

  const goToPrevDay = () => setSelectedDate(addDays(selectedDate, -1));
  const goToNextDay = () => {
    const next = addDays(selectedDate, 1);
    if (next <= getTodayDateString()) setSelectedDate(next);
  };

  const handleSaveTargets = () => {
    const cal = parseInt(targetCal, 10) || 0;
    const prot = parseInt(targetProt, 10) || 0;
    const carbs = parseInt(targetCarbs, 10) || 0;
    const fat = parseInt(targetFat, 10) || 0;
    const water = parseFloat(targetWater) || 0;
    setTargets(cal, prot, carbs, fat, water);
    setShowTargets(false);
  };

  const requestCameraPermission = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Camera permission is required.'); return false; }
    return true;
  };

  const handleTakePhoto = async () => {
    setShowLogOptions(false);
    if (!(await requestCameraPermission())) return;
    try {
      const result = await ImagePicker.launchCameraAsync({ quality: 0.4, base64: true });
      if (!result.canceled && result.assets[0]?.base64) {
        (navigation as any).navigate('MealAIConfirm', { imageBase64: result.assets[0].base64, mealType: logMealType, date: selectedDate });
      }
    } catch (e: any) { Alert.alert('Camera Error', e?.message || 'Could not capture photo'); }
  };

  const handlePickGallery = async () => {
    setShowLogOptions(false);
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Gallery permission is required.'); return; }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.4, base64: true });
      if (!result.canceled && result.assets[0]?.base64) {
        (navigation as any).navigate('MealAIConfirm', { imageBase64: result.assets[0].base64, mealType: logMealType, date: selectedDate });
      }
    } catch (e: any) { Alert.alert('Gallery Error', e?.message || 'Could not select photo'); }
  };

  const handleDescribeMeal = () => {
    setShowLogOptions(false);
    (navigation as any).navigate('MealAIConfirm', { mealType: logMealType, date: selectedDate });
  };

  const handleQuickMeal = () => {
    setShowLogOptions(false);
    (navigation as any).navigate('QuickMeals', { date: selectedDate });
  };

  const handleMealPlanner = () => {
    setShowLogOptions(false);
    (navigation as any).navigate('MealPlanner');
  };

  const handleSavedFoods = () => {
    setShowLogOptions(false);
    (navigation as any).navigate('MealAIConfirm', { mealType: logMealType, date: selectedDate });
  };

  const openEdit = (entry: MealLogEntry) => {
    (navigation as any).navigate('MealEdit', { entryId: entry.id, date: selectedDate });
  };

  const hasDinnerToday = dateIsToday && selectedDateEntries.some((e) => e.mealType === 'dinner');

  const weekOverview = useMemo(() => {
    const days: { date: string; label: string; calories: number; protein: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(getTodayDateString(), -i);
      const dayEntries = entries.filter((e) => e.date.slice(0, 10) === d);
      const totals = dayEntries.reduce((acc, e) => {
        for (const item of e.items) {
          acc.calories += item.calories || 0;
          acc.protein += item.protein || 0;
        }
        return acc;
      }, { calories: 0, protein: 0 });
      const dObj = new Date(d + 'T00:00:00+05:30');
      const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      days.push({
        date: d,
        label: d === getTodayDateString() ? 'Today' : labels[dObj.getDay()],
        calories: totals.calories,
        protein: totals.protein,
      });
    }
    return days;
  }, [entries]);

  const [graphMode, setGraphMode] = useState<'week' | 'month'>('week');

  const currentMonthKey = getTodayDateString().slice(0, 7);
  const [graphMonthKey, setGraphMonthKey] = useState(currentMonthKey);
  const [showMonthPicker, setShowMonthPicker] = useState(false);

  const earliestMonthKey = useMemo(() => {
    let min = currentMonthKey;
    for (const e of entries) {
      const k = (e.date || '').slice(0, 7);
      if (k.length === 7 && k < min) min = k;
    }
    return min;
  }, [entries, currentMonthKey]);

  // All months from earliest to current, newest first for the picker
  const monthList = useMemo(() => {
    const keys: string[] = [];
    let d = new Date(parseInt(currentMonthKey.slice(0, 4)), parseInt(currentMonthKey.slice(5, 7)) - 1, 1);
    const end = new Date(d);
    d = new Date(parseInt(earliestMonthKey.slice(0, 4)), parseInt(earliestMonthKey.slice(5, 7)) - 1, 1);
    while (d <= end) {
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      d.setMonth(d.getMonth() + 1);
    }
    keys.reverse();
    return keys;
  }, [earliestMonthKey, currentMonthKey]);

  const shiftGraphMonth = (dir: -1 | 1) => {
    const [y, m] = graphMonthKey.split('-').map(Number);
    const d = new Date(y, m - 1 + dir, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (key > currentMonthKey) return;
    setGraphMonthKey(key);
  };

  const monthLabel = useMemo(() => {
    const [y, m] = graphMonthKey.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }, [graphMonthKey]);

  const monthOverview = useMemo(() => {
    const [year, month] = graphMonthKey.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const isCurrent = graphMonthKey === currentMonthKey;
    const today = new Date(`${getTodayDateString()}T00:00:00+05:30`);
    const lastDay = isCurrent ? today.getDate() : daysInMonth;
    const days: { date: string; label: string; calories: number; protein: number }[] = [];
    for (let d = 1; d <= lastDay; d++) {
      const ds = `${graphMonthKey}-${String(d).padStart(2, '0')}`;
      const dayEntries = entries.filter((e) => e.date.slice(0, 10) === ds);
      const totals = dayEntries.reduce((acc, e) => {
        for (const item of e.items) {
          acc.calories += item.calories || 0;
          acc.protein += item.protein || 0;
        }
        return acc;
      }, { calories: 0, protein: 0 });
      days.push({
        date: ds,
        label: String(d),
        calories: totals.calories,
        protein: totals.protein,
      });
    }
    return days;
  }, [entries, graphMonthKey, currentMonthKey]);

  const activeGraphData = graphMode === 'week' ? weekOverview : monthOverview;
  const maxGraphCal = Math.max(dailyCalorieTarget, ...activeGraphData.map((d) => d.calories), 1);
  const maxGraphProt = Math.max(dailyProteinTarget, ...activeGraphData.map((d) => d.protein), 1);

  const generateDailyReport = async () => {
    setReportGenerating(true);
    try {
      const todayEntries = selectedDateEntries;
      let intake = '';
      for (const entry of todayEntries) {
        intake += `\n${entry.mealType.toUpperCase()}:\n`;
        for (const item of entry.items) {
          intake += `- ${item.name}${item.quantity ? ` (${item.quantity})` : ''}: ${item.calories}cal, ${item.protein}g P, ${item.carbs}g C, ${item.fat}g F\n`;
        }
      }
      if (!intake) intake = 'No meals logged today.';

      const { data, error } = await supabase.functions.invoke('ai-daily-report', { body: { todayIntake: intake } });
      if (data?.report) {
        setDailyReport(data.report);
        setShowReport(true);
      } else {
        setDailyReport(error?.message || 'Could not generate report.');
        setShowReport(true);
      }
    } catch (e: any) {
      setDailyReport(e?.message || 'Failed to generate report.');
      setShowReport(true);
    } finally {
      setReportGenerating(false);
    }
  };

  const formatNum = (n: number) => n.toFixed(0);

  return (
    <SafeAreaView style={styles.container}>
      <MealHeader
        title="Nutrition"
        right={
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.headerWellBtn, styles.headerWellRed]}
              onPress={() => (navigation as any).navigate('MealChat', { date: selectedDate })}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Ask AI about your nutrition"
            >
              <Ionicons name="sparkles" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerWellBtn}
              onPress={() => { setTargetCal(dailyCalorieTarget.toString()); setTargetProt(dailyProteinTarget.toString()); setTargetCarbs(dailyCarbsTarget.toString()); setTargetFat(dailyFatTarget.toString()); setTargetWater(dailyWaterTarget.toString()); setShowTargets(true); }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Meal settings"
            >
              <Ionicons name="settings-outline" size={18} color={tc.textPrimary} />
            </TouchableOpacity>
          </View>
        }
      />

      {/* Date Swapper */}
      <View style={styles.dateBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous day" onPress={goToPrevDay} style={styles.dateArrow}>
          <Ionicons name="chevron-back" size={20} color={tc.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowDatePicker(true)} activeOpacity={0.7}>
          <Text style={[styles.dateText, dateIsToday && { color: tc.action }]}>
            {dateIsToday ? 'Today' : formatDateFull(selectedDate)}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next day" onPress={goToNextDay} style={[styles.dateArrow, dateIsToday && { opacity: 0.3 }]} disabled={dateIsToday}>
          <Ionicons name="chevron-forward" size={20} color={tc.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Meal reminders now live in the settings sheet (header gear). */}

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Hero — energy intake (black widget card in light mode) */}
        <Entrance index={0}>
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroMain}>
              <Text style={styles.heroLabel}>Energy intake</Text>
              <View style={styles.targetBlockValues}>
                <Text style={styles.heroBigVal}>{formatNum(selectedDateTotals.calories)}</Text>
                <Text style={styles.heroUnit}>/ {dailyCalorieTarget} kcal</Text>
              </View>
              {dailyCalorieTarget > 0 ? (
                <Text style={styles.heroFooterText}>
                  <Text style={styles.heroFooterStrong}>{formatNum(remainingCal)} kcal</Text> left today
                </Text>
              ) : (
                <Text style={styles.heroHint}>Set daily targets.</Text>
              )}
            </View>
            <Ring
              progress={calPercent / 100}
              size={96}
              stroke={10}
              color={ox.red}
              trackColor={IS_LIGHT ? 'rgba(20,19,16,0.08)' : 'rgba(255,255,255,0.08)'}
            >
              <Text style={styles.heroRingPct}>{calPercent.toFixed(0)}%</Text>
            </Ring>
          </View>

          <View style={styles.heroMacros}>
            {([
              ['PROTEIN', selectedDateTotals.protein, dailyProteinTarget, tc.protein],
              ['CARBS', selectedDateTotals.carbs, dailyCarbsTarget, tc.carbs],
              ['FAT', selectedDateTotals.fat, dailyFatTarget, tc.fat],
            ] as const).map(([label, value, target, color]) => (
              <View key={label} style={styles.heroMacroCol}>
                <View style={styles.heroMacroLabelRow}>
                  <View style={[styles.heroMacroDot, { backgroundColor: color }]} />
                  <Text style={styles.heroMacroLabel}>{label}</Text>
                </View>
                <Text style={styles.heroMacroValue}>
                  {Math.round(value)}
                  <Text style={styles.heroMacroTarget}> / {target}g</Text>
                </Text>
                <View style={styles.heroMacroTrack}>
                  <View
                    style={{
                      height: '100%',
                      borderRadius: 9,
                      backgroundColor: color,
                      width: `${target > 0 ? Math.min(100, (value / target) * 100) : 0}%` as `${number}%`,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>

          {dailyCalorieTarget > 0 ? (
            <View style={styles.heroFooter}>
              <Text style={styles.heroFooterText}>
                <Text style={styles.heroFooterStrong}>{formatNum(remainingProt)}g</Text> protein to go
              </Text>
            </View>
          ) : null}
        </View>
        </Entrance>

        {/* LOG MEAL */}
        <TouchableOpacity style={styles.logMealBtn} onPress={() => setShowLogOptions(true)} activeOpacity={0.9}>
          <Ionicons name="add-circle" size={22} color={tc.onAction} />
          <Text style={styles.logMealBtnText}>Log meal</Text>
        </TouchableOpacity>

        {/* Nutrition Graph */}
        <Entrance index={1}>
        <View style={styles.graphCard}>
          <View style={styles.graphHeader}>
            <Text style={labelMuted}>Nutrition trend</Text>
            <View style={styles.graphToggle}>
              <TouchableOpacity
                style={[styles.toggleChip, graphMode === 'week' && styles.toggleChipActive]}
                onPress={() => setGraphMode('week')}
              >
                <Text style={[styles.toggleChipText, graphMode === 'week' && styles.toggleChipTextActive]}>7D</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleChip, graphMode === 'month' && styles.toggleChipActive]}
                onPress={() => { setGraphMode('month'); }}
              >
                <Text style={[styles.toggleChipText, graphMode === 'month' && styles.toggleChipTextActive]}>30D</Text>
              </TouchableOpacity>
            </View>
          </View>
          {graphMode === 'month' && (
            <View style={styles.monthNavRow}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shiftGraphMonth(-1)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="chevron-back" size={18} color={tc.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.monthPickerBtn} onPress={() => setShowMonthPicker(true)}>
                <Text style={styles.monthPickerText}>{monthLabel}</Text>
                <Ionicons name="chevron-down" size={12} color={tc.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next month"
                onPress={() => shiftGraphMonth(1)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={graphMonthKey >= currentMonthKey ? (IS_LIGHT ? 'rgba(20,19,16,0.15)' : 'rgba(255,255,255,0.15)') : tc.textSecondary}
                />
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.graphLegend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: tc.carbs }]} />
              <Text style={styles.legendText}>Calories</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: tc.protein }]} />
              <Text style={styles.legendText}>Protein</Text>
            </View>
          </View>
          {(() => {
            const data = activeGraphData;
            const W = data.length > 1 ? (data.length - 1) * 40 + 20 : 320;
            const H = 120;
            const padX = 16;
            const padT = 14;
            const padB = 20;
            const chartH = H - padT - padB;
            const maxV = maxGraphCal || 1;

            const calPoints = data.map((d, i) => {
              const x = padX + i * 40;
              const y = padT + chartH - (d.calories / maxV) * chartH;
              return { x, y, label: d.label, date: d.date };
            });

            let calPath = '';
            let calFill = '';
            if (calPoints.length > 1) {
              calPath = `M ${calPoints[0].x} ${calPoints[0].y}`;
              for (let i = 0; i < calPoints.length - 1; i++) {
                const cpX = calPoints[i].x + (calPoints[i + 1].x - calPoints[i].x) / 2;
                calPath += ` C ${cpX} ${calPoints[i].y}, ${cpX} ${calPoints[i + 1].y}, ${calPoints[i + 1].x} ${calPoints[i + 1].y}`;
              }
              calFill = `${calPath} L ${calPoints[calPoints.length - 1].x} ${padT + chartH} L ${calPoints[0].x} ${padT + chartH} Z`;
            }

            const protPoints = data.map((d, i) => {
              const x = padX + i * 40;
              const y = padT + chartH - (d.protein / maxGraphProt) * chartH;
              return { x, y };
            });

            const protTargetY = padT + chartH - (dailyProteinTarget / maxGraphProt) * chartH;
            const calTargetY = padT + chartH - (dailyCalorieTarget / maxV) * chartH;

            let protPath = '';
            if (protPoints.length > 1) {
              protPath = `M ${protPoints[0].x} ${protPoints[0].y}`;
              for (let i = 0; i < protPoints.length - 1; i++) {
                const cpX = protPoints[i].x + (protPoints[i + 1].x - protPoints[i].x) / 2;
                protPath += ` C ${cpX} ${protPoints[i].y}, ${cpX} ${protPoints[i + 1].y}, ${protPoints[i + 1].x} ${protPoints[i + 1].y}`;
              }
            }

            return (
              <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
                <Defs>
                  <LinearGradient id="calGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={tc.carbs} stopOpacity="0.3" />
                    <Stop offset="100%" stopColor={tc.carbs} stopOpacity="0.02" />
                  </LinearGradient>
                </Defs>
                {calFill ? <Path d={calFill} fill="url(#calGrad)" /> : null}
                {dailyCalorieTarget > 0 && (
                  <Path
                    d={`M ${padX} ${calTargetY} L ${padX + (data.length - 1) * 40} ${calTargetY}`}
                    stroke={tc.carbs}
                    strokeWidth="1"
                    strokeOpacity="0.4"
                    fill="none"
                    strokeDasharray="2,4"
                  />
                )}
                {calPath ? <Path d={calPath} stroke={tc.carbs} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
                {dailyProteinTarget > 0 && (
                  <Path
                    d={`M ${padX} ${protTargetY} L ${padX + (data.length - 1) * 40} ${protTargetY}`}
                    stroke={tc.protein}
                    strokeWidth="1"
                    strokeOpacity="0.35"
                    fill="none"
                    strokeDasharray="2,4"
                  />
                )}
                {protPath ? <Path d={protPath} stroke={tc.protein} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
                {protPoints.map((p, i) => (
                  <Circle
                    key={`p-${data[i].date}`}
                    cx={p.x}
                    cy={p.y}
                    r="3"
                    fill={tc.protein}
                    stroke={tc.surface}
                    strokeWidth="1.5"
                  />
                ))}
                {data.map((d, i) => (
                  <SvgText
                    key={d.date}
                    x={padX + i * 40}
                    y={H - 4}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight={d.date === getTodayDateString() ? '700' : '400'}
                    fill={d.date === getTodayDateString() ? tc.protein : tc.textMuted}
                  >
                    {d.label}
                  </SvgText>
                ))}
              </Svg>
            );
          })()}
        </View>
        </Entrance>

        {/* Meals Timeline — grouped by meal type */}
        <Text style={[labelMuted, { marginTop: 4 }]}>Timeline</Text>
        {selectedDateEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconWell}>
              <Ionicons name="restaurant-outline" size={20} color={tc.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>Nothing logged yet</Text>
            <Text style={styles.emptyText2}>
              {dateIsToday ? 'Tap LOG MEAL to add your first meal for today.' : 'No meals logged for this date.'}
            </Text>
          </View>
        ) : (
          MEAL_TYPES.map((type) => {
            const group = selectedDateEntries.filter((e) => e.mealType === type);
            if (group.length === 0) return null;
            const meta = MEAL_META[type];
            const groupCal = group.reduce(
              (s, e) => s + e.items.reduce((a, i) => a + (i.calories || 0), 0),
              0
            );
            return (
              <View key={type} style={styles.timelineGroup}>
                <View style={styles.timelineRail}>
                  <View style={[styles.timelineDot, { backgroundColor: meta.color }]} />
                  <View style={styles.timelineConnector} />
                </View>
                <View style={styles.timelineBody}>
                <View style={styles.timelineGroupHead}>
                  <View style={[styles.timelineIconWell, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon as any} size={14} color={meta.color} />
                  </View>
                  <Text style={styles.timelineGroupLabel}>{meta.label}</Text>
                  <Text style={styles.timelineGroupCal}>{groupCal} kcal</Text>
                </View>
                {group.map((entry, gi) => {
                  const mealCal = entry.items.reduce((s, i) => s + (i.calories || 0), 0);
                  const mealProt = entry.items.reduce((s, i) => s + (i.protein || 0), 0);
                  const mealCarbs = entry.items.reduce((s, i) => s + (i.carbs || 0), 0);
                  const mealFat = entry.items.reduce((s, i) => s + (i.fat || 0), 0);
                  const itemNames = entry.items.map((i) => i.name);
                  const mealLabel = itemNames.length >= 2
                    ? `${itemNames[0]} + ${itemNames.length - 1} more`
                    : itemNames.length === 1
                      ? itemNames[0]
                      : meta.label;
                  return (
                    <Entrance key={entry.id} index={(gi % 4) + 1}>
                      <SwipeableMealRow
                        onEdit={() => openEdit(entry)}
                        onDelete={() =>
                          Alert.alert('Delete meal', 'This logged meal will be removed.', [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => deleteEntry(entry.id) },
                          ])
                        }
                      >
                      <TouchableOpacity style={card} onPress={() => openEdit(entry)} activeOpacity={0.7}>
                        <View style={styles.mealRow}>
                          <View style={styles.mealLeft}>
                            <Text style={styles.mealName} numberOfLines={1}>{mealLabel}</Text>
                            {itemNames.length > 1 && (
                              <View style={styles.mealItemsRow}>
                                {entry.items.slice(0, 3).map((item, i) => (
                                  <Text key={i} style={styles.mealItemPill} numberOfLines={1}>{item.name}</Text>
                                ))}
                                {entry.items.length > 3 && <Text style={styles.mealItemPill}>+{entry.items.length - 3}</Text>}
                              </View>
                            )}
                            {entry.notes ? (
                              <Text style={styles.mealNotes} numberOfLines={1}>{entry.notes}</Text>
                            ) : null}
                          </View>
                          <View style={styles.mealRight}>
                            <View style={styles.mealMacroDots}>
                              {mealProt > 0 && <View style={macroDot(tc.protein)} />}
                              {mealCarbs > 0 && <View style={macroDot(tc.carbs)} />}
                              {mealFat > 0 && <View style={macroDot(tc.fat)} />}
                            </View>
                            <Text style={styles.mealKcal}>{mealCal} kcal</Text>
                            <Text style={styles.mealProtein}>{mealProt}g P</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={tc.textMuted} />
                        </View>
                      </TouchableOpacity>
                      </SwipeableMealRow>
                    </Entrance>
                  );
                })}
                </View>
              </View>
            );
          })
        )}

        {/* EOD Daily Report */}
        {hasDinnerToday && (
          <View style={styles.reportSection}>
            {reportGenerating ? (
              <View style={styles.reportLoading}>
                <ActivityIndicator size="small" color={tc.action} />
                <Text style={styles.reportLoadingText}>Generating daily report...</Text>
              </View>
            ) : !showReport ? (
              <TouchableOpacity style={styles.reportBtn} onPress={generateDailyReport} activeOpacity={0.9}>
                <Ionicons name="sparkles" size={16} color={tc.onAction} />
                <Text style={styles.reportBtnText}>Generate Daily Report</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.reportCard}>
                <View style={styles.reportCardHeader}>
                  <Ionicons name="sparkles" size={14} color={tc.action} />
                  <Text style={styles.reportCardTitle}>Daily Report</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close report" onPress={() => setShowReport(false)}>
                    <Ionicons name="close-circle" size={18} color={tc.textSecondary} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.reportText}>{dailyReport}</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Month Picker — Bottom Sheet */}
      <Modal visible={showMonthPicker} transparent animationType="slide" onRequestClose={() => setShowMonthPicker(false)}>
        <View style={styles.sheetOverlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Select Month</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close month picker" onPress={() => setShowMonthPicker(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={20} color={tc.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {monthList.map((key) => {
                const [y, m] = key.split('-').map(Number);
                const label = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
                const selected = key === graphMonthKey;
                const isCurrent = key === currentMonthKey;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.monthOption, selected && styles.monthOptionActive]}
                    onPress={() => { setGraphMonthKey(key); setShowMonthPicker(false); }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.monthOptionText, selected && styles.monthOptionTextActive]}>
                      {label}{isCurrent ? ' · This month' : ''}
                    </Text>
                    {selected && <Ionicons name="checkmark" size={18} color={tc.action} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Log Options — Bottom Sheet */}
      <Modal visible={showLogOptions} transparent animationType="slide" onRequestClose={() => setShowLogOptions(false)}>
        <View style={styles.sheetOverlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>Log meal</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close log options" onPress={() => setShowLogOptions(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={20} color={tc.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.sheetSectionLabel}>Meal type</Text>
            <MealTypeSelector value={logMealType} onChange={setLogMealType} style={{ marginBottom: 14 }} />

            <Text style={[styles.sheetSectionLabel, { marginTop: 4 }]}>How would you like to log it?</Text>
            <TouchableOpacity style={styles.sheetTileHero} onPress={handleTakePhoto} activeOpacity={0.8}>
              <View style={styles.sheetTileHeroIcon}>
                <Ionicons name="camera" size={22} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTileHeroTitle}>Take Photo</Text>
                <Text style={styles.sheetTileHeroSub}>AI analyzes your meal</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.8)" />
            </TouchableOpacity>
            <View style={styles.sheetGrid}>
              <TouchableOpacity style={styles.sheetTile} onPress={handlePickGallery} activeOpacity={0.7}>
                <View style={[styles.sheetTileIcon, { backgroundColor: tc.tertiaryContainer }]}>
                  <Ionicons name="images-outline" size={22} color={tc.tertiary} />
                </View>
                <Text style={styles.sheetTileTitle}>From Gallery</Text>
                <Text style={styles.sheetTileSub}>Pick an existing photo</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.sheetTile} onPress={handleDescribeMeal} activeOpacity={0.7}>
                <View style={[styles.sheetTileIcon, { backgroundColor: tc.amberDim }]}>
                  <Ionicons name="text-outline" size={22} color={tc.amber} />
                </View>
                <Text style={styles.sheetTileTitle}>Describe Meal</Text>
                <Text style={styles.sheetTileSub}>Speak or type · AI estimates</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.sheetTile} onPress={handleQuickMeal} activeOpacity={0.7}>
                <View style={[styles.sheetTileIcon, { backgroundColor: tc.carbsBg }]}>
                  <Ionicons name="bookmark-outline" size={22} color={tc.carbs} />
                </View>
                <Text style={styles.sheetTileTitle}>Quick Meals</Text>
                <Text style={styles.sheetTileSub}>Log a saved recipe</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.sheetTile} onPress={handleSavedFoods} activeOpacity={0.7}>
                <View style={[styles.sheetTileIcon, { backgroundColor: tc.proteinBg }]}>
                  <Ionicons name="scale-outline" size={22} color={tc.protein} />
                </View>
                <Text style={styles.sheetTileTitle}>My foods</Text>
                <Text style={styles.sheetTileSub}>Saved per 100 g</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.sheetTile} onPress={handleMealPlanner} activeOpacity={0.7}>
                <View style={[styles.sheetTileIcon, { backgroundColor: tc.tertiaryContainer }]}>
                  <Ionicons name="calendar-outline" size={22} color={tc.tertiary} />
                </View>
                <Text style={styles.sheetTileTitle}>Week plan</Text>
                <Text style={styles.sheetTileSub}>Plan the week's meals</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.sheetCancel} onPress={() => setShowLogOptions(false)}>
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Date Picker Modal */}
      <CalendarPicker
        visible={showDatePicker}
        selected={new Date(selectedDate + 'T12:00:00')}
        onSelect={(d) => {
          setSelectedDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
          setShowDatePicker(false);
        }}
        onClose={() => setShowDatePicker(false)}
      />

      {/* Settings Modal — reminders + daily targets */}
      <Modal visible={showTargets} transparent animationType="none" onRequestClose={() => setShowTargets(false)}>
        <View style={styles.modalCenter}>
          <View style={styles.targetModalCard}>
            <Text style={styles.modalTitle}>Meals settings</Text>
            <View style={styles.settingsToggleRow}>
              <Text style={styles.targetFieldLabel}>Meal reminders</Text>
              <BellToggle
                value={mealRemindersEnabled}
                onChange={handleToggleMealReminders}
                accent={ox.red}
                accessibilityLabel="Meal reminders"
              />
            </View>
            {([
              ['Calorie Target', targetCal, setTargetCal, 'number-pad'],
              ['Protein (g)', targetProt, setTargetProt, 'number-pad'],
              ['Carbs (g)', targetCarbs, setTargetCarbs, 'number-pad'],
              ['Fat (g)', targetFat, setTargetFat, 'number-pad'],
              ['Water (L)', targetWater, setTargetWater, 'decimal-pad'],
            ] as const).map(([label, value, setter, keyboard]) => (
              <View style={styles.targetField} key={label}>
                <Text style={styles.targetFieldLabel}>{label}</Text>
                <TextInput
                  style={styles.targetFieldInput}
                  value={value}
                  onChangeText={setter}
                  keyboardType={keyboard as any}
                  placeholderTextColor={tc.textMuted}
                />
              </View>
            ))}
            <TouchableOpacity style={styles.saveBtn} onPress={handleSaveTargets}>
              <Text style={styles.saveBtnText}>Save targets</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetCancel} onPress={() => setShowTargets(false)}>
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Floating AI Button — draggable */}
      <DraggableFab
        icon="sparkles"
        color={tc.canvas}
        storageKey="meridian-fab-meals"
        onPress={() => (navigation as any).navigate('MealAISuggestions')}
        accessibilityLabel="Ask AI about meals"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  appBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 64,
    paddingHorizontal: ts.gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tc.border,
  },
  appBarCenter: { alignItems: 'center' },
  appBarTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: tc.textPrimary,
    letterSpacing: -0.3,
  },
  iconBtn: { padding: 8, borderRadius: tr.full },
  iconBtnSmall: { padding: 6, borderRadius: tr.full },

  // Date bar
  dateBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: ts.gutter,
    paddingVertical: 12,
  },
  dateText: {
    fontSize: 15,
    fontWeight: '600',
    color: tc.textSecondary,
  },
  dateArrow: { padding: 6 },

  // Meal reminder toggle row
  remindersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginHorizontal: ts.gutter,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tc.surface,
  },
  remindersIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: tc.actionDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remindersTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: tc.textPrimary,
  },
  remindersSub: {
    fontSize: 11.5,
    color: tc.textMuted,
    marginTop: 2,
  },

  scroll: { padding: ts.gutter, gap: 14, paddingBottom: 50 },

  headerWellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: tc.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerWellRed: { backgroundColor: tc.action },

  // ── Hero (energy intake) ──
  heroCard: {
    backgroundColor: IS_LIGHT ? tc.cardBlack : tc.surface,
    borderRadius: 30,
    padding: 20,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: IS_LIGHT ? tc.cardBlack : tc.border,
    ...(IS_LIGHT
      ? {
          shadowColor: '#141310',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.12,
          shadowRadius: 18,
          elevation: 3,
        }
      : {}),
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: IS_LIGHT ? 'rgba(255,255,255,0.6)' : tc.textMuted,
  },
  heroBigVal: {
    fontSize: 46,
    fontWeight: '700',
    letterSpacing: -2,
    color: IS_LIGHT ? '#FFFFFF' : tc.textPrimary,
  },
  heroUnit: {
    fontSize: 13,
    fontWeight: '500',
    color: IS_LIGHT ? 'rgba(255,255,255,0.55)' : tc.textMuted,
  },
  heroMain: { flex: 1, paddingRight: 12, gap: 2 },
  heroRingPct: {
    fontSize: 18,
    fontWeight: '700',
    color: IS_LIGHT ? '#FFFFFF' : tc.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroMacros: {
    flexDirection: 'row',
    gap: 14,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: IS_LIGHT ? 'rgba(255,255,255,0.12)' : tc.border,
  },
  heroMacroCol: { flex: 1, gap: 4 },
  heroMacroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMacroDot: { width: 7, height: 7, borderRadius: 4 },
  heroMacroLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: IS_LIGHT ? 'rgba(255,255,255,0.6)' : tc.textMuted,
  },
  heroMacroValue: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: IS_LIGHT ? '#FFFFFF' : tc.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroMacroTarget: {
    fontSize: 11,
    fontWeight: '500',
    color: IS_LIGHT ? 'rgba(255,255,255,0.55)' : tc.textMuted,
  },
  heroMacroTrack: {
    height: 5,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: IS_LIGHT ? 'rgba(255,255,255,0.12)' : tc.trackOnBlack,
  },
  heroFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: IS_LIGHT ? 'rgba(255,255,255,0.12)' : tc.border,
  },
  heroFooterText: {
    fontSize: 12,
    color: IS_LIGHT ? 'rgba(255,255,255,0.65)' : tc.textSecondary,
  },
  heroFooterStrong: {
    fontWeight: '800',
    color: IS_LIGHT ? '#FFFFFF' : tc.textPrimary,
  },
  heroHint: {
    fontSize: 12,
    lineHeight: 17,
    color: IS_LIGHT ? 'rgba(255,255,255,0.65)' : tc.textSecondary,
  },

  // ── Timeline groups ──
  timelineGroup: { flexDirection: 'row', gap: 10 },
  timelineRail: { width: 10, alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 8 },
  timelineConnector: { width: 2, flex: 1, backgroundColor: tc.border, marginTop: 4 },
  timelineBody: { flex: 1, gap: 8 },
  timelineGroupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  timelineIconWell: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineGroupLabel: { fontSize: 13, fontWeight: '700', color: tc.textPrimary },
  timelineGroupCal: { marginLeft: 'auto', fontSize: 11, fontWeight: '600', color: tc.textMuted },
  mealNotes: { fontSize: 11, color: tc.textMuted },
  emptyCard: {
    ...card,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconWell: {
    width: 44,
    height: 44,
    borderRadius: tr.DEFAULT,
    backgroundColor: wellBg(0.05),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: tc.textPrimary },
  emptyText2: { fontSize: 12, color: tc.textMuted, textAlign: 'center' },

  // ── Daily Targets ──
  targetsCard: {
    ...card,
    padding: 16,
    gap: 12,
  },
  targetsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  targetsUpdated: {
    fontSize: 10,
    color: tc.textMuted,
    fontWeight: '500',
  },
  targetsRow: {
    flexDirection: 'row',
  },
  targetBlockFull: {
    padding: 12,
    gap: 8,
    borderRadius: tr.DEFAULT,
  },
  targetBlockAccent: {
    backgroundColor: tc.actionDim,
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  targetBlockHalf: {
    flex: 1,
    gap: 6,
    padding: 14,
  },
  targetBlockHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  targetLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  targetBlockLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: tc.textMuted,
    letterSpacing: 0.8,
  },
  targetBlockPct: {
    fontSize: 13,
    fontWeight: '700',
    color: tc.textPrimary,
  },
  targetBlockValues: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  targetBlockUnit: {
    fontSize: 11,
    color: tc.textMuted,
    fontWeight: '500',
  },
  targetBlockSmall: {
    flex: 1,
    gap: 6,
    padding: 14,
  },
  targetValuesRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  targetSmallVal: {
    fontSize: 20,
    fontWeight: '700',
    color: tc.textPrimary,
  },
  targetSmallUnit: {
    fontSize: 10,
    color: tc.textMuted,
    fontWeight: '500',
  },
  progressFillWhite: {
    height: 1.5,
    backgroundColor: tc.textPrimary,
    borderRadius: 1,
    opacity: 0.7,
  },
  progressFillAction: {
    height: 1.5,
    backgroundColor: tc.action,
    borderRadius: 1,
  },
  progressFillCarb: {
    height: 1.5,
    backgroundColor: tc.carbs,
    borderRadius: 1,
  },
  progressFillFat: {
    height: 1.5,
    backgroundColor: tc.fat,
    borderRadius: 1,
  },
  proteinRemaining: {
    fontSize: 10,
    fontWeight: '600',
    color: tc.action,
    marginLeft: 12,
  },

  // ── Remaining ──
  remainingCard: {
    ...card,
    padding: 14,
    gap: 10,
  },
  remainingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  remainingItem: {
    flex: 1,
    gap: 2,
  },
  remainingVal: {
    fontSize: 18,
    fontWeight: '700',
    color: tc.textPrimary,
  },
  remainingLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: tc.textMuted,
    letterSpacing: 0.4,
  },
  remainingDivider: {
    width: 1,
    height: 32,
    backgroundColor: tc.border,
    marginHorizontal: 16,
  },
  remainingHint: {
    fontSize: 12,
    color: tc.textSecondary,
    lineHeight: 17,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
  },

  // ── Log Meal ──
  logMealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ox.red,
    height: 52,
    borderRadius: 999,
  },
  logMealBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: ox.white,
  },

  // ── Graph ──
  graphCard: {
    ...card,
    padding: 16,
    gap: 10,
  },
  graphHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  graphToggle: {
    flexDirection: 'row',
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(244,247,251,0.06)'),
    borderRadius: tr.full,
    padding: 2,
    gap: 2,
  },
  toggleChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: tr.full,
  },
  toggleChipActive: {
    backgroundColor: ox.red,
  },
  toggleChipText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: tc.textMuted,
  },
  toggleChipTextActive: {
    color: ox.white,
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  monthPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: tr.full,
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(244,247,251,0.06)'),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  monthPickerText: {
    fontSize: 12,
    fontWeight: '600',
    color: tc.textPrimary,
  },
  monthOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: tr.DEFAULT,
  },
  monthOptionActive: {
    backgroundColor: tc.actionDim,
  },
  monthOptionText: {
    fontSize: 14,
    fontWeight: '500',
    color: tc.textPrimary,
  },
  monthOptionTextActive: {
    fontWeight: '700',
  },
  graphLegend: {
    flexDirection: 'row',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 1.5,
  },
  legendText: {
    fontSize: 10,
    color: tc.textMuted,
    fontWeight: '500',
  },

  // ── Meal Timeline ──
  emptyText: {
    fontSize: 13,
    color: tc.textMuted,
    textAlign: 'center',
    paddingVertical: 24,
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  mealLeft: {
    flex: 1,
    gap: 6,
  },
  mealTypePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mealDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  mealTypeText: {
    fontSize: 10,
    fontWeight: '600',
    color: tc.textMuted,
    letterSpacing: 0.5,
  },
  mealName: {
    fontSize: 14,
    fontWeight: '600',
    color: tc.textPrimary,
  },
  mealItemsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  mealItemPill: {
    fontSize: 10,
    color: tc.textMuted,
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.04)' : 'rgba(244,247,251,0.04)'),
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  mealRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  mealMacroDots: {
    flexDirection: 'row',
    gap: 3,
    marginBottom: 2,
  },
  mealKcal: {
    fontSize: 14,
    fontWeight: '700',
    color: tc.textPrimary,
  },
  mealProtein: {
    fontSize: 11,
    color: tc.protein,
    fontWeight: '600',
  },

  // ── Sheet ──
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: tc.surfaceRaised,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    padding: 18,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    backgroundColor: 'rgba(198,197,215,0.2)',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: tc.textPrimary,
  },
  sheetSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: tc.textMuted,
    letterSpacing: 0.2,
    marginBottom: 8,
  },
  mealTypeLogRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
  },
  mealTypeLogChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    borderRadius: tr.DEFAULT,
    backgroundColor: tc.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  mealTypeLogText: { fontSize: 10, fontWeight: '600', color: tc.textMuted },
  sheetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sheetTile: {
    width: '48.5%',
    backgroundColor: tc.surface,
    borderRadius: 26,
    padding: 14,
    gap: 12,
    minHeight: 128,
  },
  sheetTileIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tc.surfaceRaised,
  },
  sheetTileTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: tc.textPrimary,
  },
  sheetTileSub: {
    fontSize: 12.5,
    color: tc.textSecondary,
    lineHeight: 16,
  },
  sheetTileHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: ox.red,
    borderRadius: 26,
    padding: 16,
    marginBottom: 8,
  },
  sheetTileHeroIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  sheetTileHeroTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  sheetTileHeroSub: { fontSize: 12.5, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  sheetCancel: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  sheetCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: tc.textSecondary,
  },

  // ── Modals ──
  modalCenter: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: tc.textPrimary,
    textAlign: 'center',
    marginBottom: 18,
  },
  // ── Targets Modal ──
  targetModalCard: {
    backgroundColor: tc.surface,
    borderRadius: 30,
    padding: 22,
    width: '100%',
  },
  targetField: { gap: 6, marginBottom: 12 },
  settingsToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  targetFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: tc.textMuted,
    letterSpacing: 0.2,
  },
  targetFieldInput: {
    backgroundColor: (IS_LIGHT ? 'rgba(20,19,16,0.04)' : 'rgba(244,247,251,0.06)'),
    borderRadius: 18,
    height: 50,
    paddingHorizontal: 16,
    color: tc.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  saveBtn: {
    backgroundColor: ox.red,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: ox.white,
  },

  // ── Report ──
  reportSection: { marginTop: 4 },
  reportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: tc.action,
    paddingVertical: 14,
    borderRadius: tr.DEFAULT,
  },
  reportBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: tc.onAction,
  },
  reportLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  reportLoadingText: {
    fontSize: 13,
    color: tc.textSecondary,
  },
  reportCard: {
    ...card,
    borderColor: tc.borderFocus,
    padding: 14,
    gap: 10,
  },
  reportCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reportCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: tc.textPrimary,
    flex: 1,
  },
  reportText: {
    fontSize: 12,
    color: tc.textSecondary,
    lineHeight: 18,
  },
});
