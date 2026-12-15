/**
 * MealUI — shared chrome for the meals module: screen header, meal-type
 * selector (the single MEAL_META source), macro progress bar and the
 * nutrient input used by every item editor. Token-driven, so dark keeps
 * the original design and light gets the guanmo widget look for free.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { tc, ts, tr, progressTrack } from '../../../shared/theme/tracend';
import { ox } from '../../../shared/theme/meridian';
import { wellBg } from '../mealTheme';

export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export const MEAL_META: Record<MealType, { label: string; icon: string; color: string; bg: string }> = {
  breakfast: { label: 'Breakfast', icon: 'sunny-outline', color: tc.amber, bg: tc.amberDim },
  lunch: { label: 'Lunch', icon: 'restaurant-outline', color: tc.protein, bg: tc.proteinBg },
  snack: { label: 'Snack', icon: 'nutrition-outline', color: tc.carbs, bg: tc.carbsBg },
  dinner: { label: 'Dinner', icon: 'moon-outline', color: tc.tertiary, bg: tc.tertiaryContainer },
};

/** Suggested descriptions for the Describe flow's example chips. */
export const DESCRIBE_EXAMPLES = [
  '2 chapatis with paneer curry',
  'Oats with banana and peanut butter',
  'Chicken rice bowl with dal',
  '2 boiled eggs and toast',
];

/** Standard meal-module app bar: back well, centred title/subtitle, right slot. */
export function MealHeader({
  title,
  subtitle,
  right,
  onBack,
  large,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onBack?: () => void;
  /** OxygenOS layout: action row, then an oversized left title. */
  large?: boolean;
}) {
  const navigation = useNavigation();
  if (large) {
    return (
      <View style={styles.headerLarge}>
        <View style={styles.headerLargeTop}>
          <TouchableOpacity
            style={styles.headerCircle}
            onPress={onBack ?? (() => navigation.goBack())}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={20} color={tc.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {right}
        </View>
        <Text style={styles.headerLargeTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.headerLargeSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
    );
  }
  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.headerBtn}
        onPress={onBack ?? (() => navigation.goBack())}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="Go back"
      >
        <Ionicons name="chevron-back" size={20} color={tc.textPrimary} />
      </TouchableOpacity>
      <View style={styles.headerCenter}>
        <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.headerSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <View style={styles.headerRight}>{right ?? <View style={styles.headerBtn} />}</View>
    </View>
  );
}

/** 4-slot meal-type picker. Dark: per-meal tint. Light: black pill, white type. */
export function MealTypeSelector({
  value,
  onChange,
  style,
}: {
  value: MealType;
  onChange: (t: MealType) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.typeRow, style]}>
      {MEAL_TYPES.map((type) => {
        const m = MEAL_META[type];
        const selected = value === type;
        return (
          <TouchableOpacity
            key={type}
            style={[
              styles.typeChip,
              selected && { backgroundColor: ox.red, borderColor: ox.red },
            ]}
            onPress={() => onChange(type)}
            activeOpacity={0.75}
            accessibilityState={{ selected }}
          >
            <Ionicons
              name={m.icon as any}
              size={14}
              color={selected ? ox.white : tc.textMuted}
            />
            <Text
              style={[
                styles.typeChipText,
                selected && { color: ox.white },
              ]}
              numberOfLines={1}
            >
              {m.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Label + value + progress bar for one macro/nutrient against its target. */
export function MacroBar({
  label,
  value,
  unit,
  target,
  color,
  big = false,
  onDark = false,
}: {
  label: string;
  value: number;
  unit: string;
  target?: number;
  color: string;
  big?: boolean;
  /** White-on-black variant for the light-mode hero card. */
  onDark?: boolean;
}) {
  const pct = target && target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <View style={styles.macroBlock}>
      <View style={styles.macroHead}>
        <View style={styles.macroLabelRow}>
          <View style={[styles.macroDot, { backgroundColor: color }]} />
          <Text style={[styles.macroLabel, onDark && styles.macroLabelOnDark]}>{label}</Text>
        </View>
        {target ? (
          <Text style={[styles.macroPct, onDark && styles.macroPctOnDark]}>{pct.toFixed(0)}%</Text>
        ) : null}
      </View>
      <View style={styles.macroValues}>
        <Text style={[big ? styles.macroBigVal : styles.macroVal, onDark && styles.macroValOnDark]}>
          {Math.round(value)}
        </Text>
        <Text style={[styles.macroUnit, onDark && styles.macroUnitOnDark]}>
          {unit}{target ? ` / ${Math.round(target)}${unit}` : ''}
        </Text>
      </View>
      <View style={[progressTrack, onDark && styles.macroTrackOnDark]}>
        <View
          style={{
            height: progressTrack.height,
            width: `${pct}%` as `${number}%`,
            backgroundColor: color,
            borderRadius: progressTrack.height / 2,
          }}
        />
      </View>
    </View>
  );
}

/** Labelled numeric/text well used in every food-item editor. */
export function NutrientField({
  label,
  value,
  onChangeText,
  keyboardType = 'decimal-pad',
  onFocus,
  color,
  placeholder = '0',
  style,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: KeyboardTypeOptions;
  onFocus?: () => void;
  color?: string;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.nutriField, style]}>
      <View style={styles.nutriLabelRow}>
        {color ? <View style={[styles.nutriDot, { backgroundColor: color }]} /> : null}
        <Text style={styles.nutriLabel}>{label}</Text>
      </View>
      <TextInput
        style={styles.nutriInput}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={tc.textMuted}
        textAlign="center"
      />
    </View>
  );
}

export const mealChromeStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  scroll: { padding: ts.gutter, gap: 14, paddingBottom: 48 },
});

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 64,
    paddingHorizontal: ts.gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tc.border,
    gap: 8,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: tr.DEFAULT,
    backgroundColor: wellBg(),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: tc.textPrimary, letterSpacing: -0.3 },
  headerSubtitle: { fontSize: 11, color: tc.textMuted, marginTop: 1 },
  headerRight: { width: 40, alignItems: 'flex-end' },
  headerLarge: { paddingHorizontal: ts.gutter, paddingTop: 6, paddingBottom: 10 },
  headerLargeTop: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  headerCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: tc.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLargeTitle: {
    fontSize: 29,
    fontWeight: '700',
    letterSpacing: -0.7,
    color: tc.textPrimary,
    marginTop: 12,
  },
  headerLargeSubtitle: { fontSize: 12.5, color: tc.textMuted, marginTop: 4 },

  typeRow: { flexDirection: 'row', gap: 6 },
  typeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: tr.lg,
    backgroundColor: tc.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  typeChipLightOn: { backgroundColor: tc.cardBlack, borderColor: tc.cardBlack },
  typeChipText: { fontSize: 11, fontWeight: '600', color: tc.textMuted },
  typeChipTextLightOn: { color: '#FFFFFF' },

  macroBlock: { gap: 7 },
  macroHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  macroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroDot: { width: 6, height: 6, borderRadius: 3 },
  macroLabel: { fontSize: 9, fontWeight: '700', color: tc.textMuted, letterSpacing: 0.8 },
  macroPct: { fontSize: 12, fontWeight: '700', color: tc.textPrimary },
  macroValues: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  macroVal: { fontSize: 20, fontWeight: '700', color: tc.textPrimary },
  macroBigVal: { fontSize: 30, fontWeight: '800', color: tc.textPrimary, letterSpacing: -0.5 },
  macroUnit: { fontSize: 11, color: tc.textMuted, fontWeight: '500' },
  macroLabelOnDark: { color: 'rgba(255,255,255,0.65)' },
  macroPctOnDark: { color: '#FFFFFF' },
  macroValOnDark: { color: '#FFFFFF' },
  macroUnitOnDark: { color: 'rgba(255,255,255,0.55)' },
  macroTrackOnDark: { backgroundColor: tc.trackOnBlack },

  nutriField: { flex: 1, gap: 4 },
  nutriLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  nutriDot: { width: 5, height: 5, borderRadius: 2.5 },
  nutriLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: tc.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  nutriInput: {
    height: 38,
    backgroundColor: wellBg(),
    borderRadius: tr.sm,
    textAlign: 'center',
    color: tc.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
});
