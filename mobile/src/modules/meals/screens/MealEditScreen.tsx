/**
 * MealEditScreen — Add/edit meal entries by date and meal type with food
 * item editing. Live totals ride in the sticky footer with the save action.
 */
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useMealStore, MealFoodItem, MealLogEntry, SavedFood } from '../store';
import { scaleMacros } from '../nutrition';
import { rebalanceItem } from '../editItems';
import { useAuth } from '../../../services/AuthProvider';
import { getTodayDateString, formatDateFull } from '../../../shared/istDate';
import { tc, ts, tr, card, labelMuted } from '../../../shared/theme/tracend';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';
import { MealHeader, MealTypeSelector, NutrientField, mealChromeStyles, type MealType } from '../components/MealUI';
import { wellBg } from '../mealTheme';

type RouteParams = {
  MealEdit: {
    entryId?: string;
    date?: string;
    mealType?: MealType;
  };
};

const NUTRI_FIELDS: { label: string; key: 'calories' | 'protein' | 'carbs' | 'fat'; color: string }[] = [
  { label: 'Calories', key: 'calories', color: tc.calories },
  { label: 'Protein', key: 'protein', color: tc.protein },
  { label: 'Carbs', key: 'carbs', color: tc.carbs },
  { label: 'Fat', key: 'fat', color: tc.fat },
];

export default function MealEditScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'MealEdit'>>();
  const { entryId, date: paramDate, mealType: paramType } = route.params || {};
  const entries = useMealStore((s) => s.entries);
  const addEntry = useMealStore((s) => s.addEntry);
  const editEntry = useMealStore((s) => s.editEntry);
  const deleteEntry = useMealStore((s) => s.deleteEntry);
  const savedFoods = useMealStore((s) => s.savedFoods) || [];
  const { user } = useAuth();
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();

  const existing = entryId ? entries.find((e) => e.id === entryId) : null;
  const isEdit = !!existing;

  const [mealType, setMealType] = useState<MealType>(existing?.mealType || paramType || 'breakfast');
  const [mealDate, setMealDate] = useState(existing?.date.slice(0, 10) || paramDate || getTodayDateString());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [foodItems, setFoodItems] = useState<MealFoodItem[]>(
    existing?.items?.length ? existing.items : [{ name: '', quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 }]
  );
  const [mealNotes, setMealNotes] = useState(existing?.notes || '');

  const addFoodRow = () => setFoodItems((prev) => [...prev, { name: '', quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 }]);

  /** Add a saved food at 100 g - the weight field rescales it from there. */
  const addSavedFood = (food: SavedFood) =>
    setFoodItems((prev) => {
      const kept = prev.filter((f) => f.name.trim() || f.calories > 0 || f.quantity.trim());
      return [
        ...kept,
        {
          name: food.name,
          quantity: '100g',
          per100g: food.per100g,
          ...scaleMacros(food.per100g, 100),
        },
      ];
    });

  const removeFoodRow = (i: number) =>
    setFoodItems((prev) => {
      const next = prev.filter((_, idx) => idx !== i);
      return next.length ? next : [{ name: '', quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 }];
    });

  const moveFoodRow = (i: number, dir: -1 | 1) =>
    setFoodItems((prev) => {
      const target = i + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[target]] = [next[target], next[i]];
      return next;
    });

  const updateFoodItem = (i: number, field: keyof MealFoodItem, value: string) => {
    setFoodItems((prev) => {
      if (!prev[i]) return prev;
      const updated = [...prev];
      const item = updated[i];
      if (field === 'name' || field === 'quantity') {
        // A known food and a weight ("150g", "1 cup"): the macros follow it.
        updated[i] = rebalanceItem({ ...item, [field]: value }, savedFoods);
      } else {
        updated[i] = { ...item, [field]: parseFloat(value) || 0 };
      }
      return updated;
    });
  };

  const totals = foodItems.reduce(
    (acc, f) => ({
      calories: acc.calories + (f.calories || 0),
      protein: acc.protein + (f.protein || 0),
      carbs: acc.carbs + (f.carbs || 0),
      fat: acc.fat + (f.fat || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const handleSave = () => {
    const validItems = foodItems.filter((f) => f.name.trim());
    if (validItems.length === 0) {
      Alert.alert('Nothing to save', 'Add at least one food item.');
      return;
    }
    const entry: Omit<MealLogEntry, 'id'> = {
      date: new Date(mealDate + 'T12:00:00+05:30').toISOString(),
      mealType,
      items: validItems,
      notes: mealNotes.trim(),
    };
    if (isEdit && existing) {
      editEntry(existing.id, entry, user?.id);
    } else {
      addEntry(entry, user?.id);
    }
    navigation.goBack();
  };

  const handleDelete = () => {
    if (!existing) return;
    Alert.alert('Delete meal', 'This logged meal will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteEntry(existing.id, user?.id);
          navigation.goBack();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={mealChromeStyles.container}>
      <MealHeader
        title={isEdit ? 'Edit meal' : 'New meal'}
        subtitle={formatDateFull(mealDate)}
        right={
          <TouchableOpacity
            style={styles.headerSaveWell}
            onPress={handleSave}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Save meal"
          >
            <Ionicons name="checkmark" size={18} color={tc.onAction} />
          </TouchableOpacity>
        }
      />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={kbScrollRef}
          onScroll={kbOnScroll}
          scrollEventThrottle={16}
          contentContainerStyle={mealChromeStyles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={labelMuted}>Meal Type</Text>
          <MealTypeSelector value={mealType} onChange={setMealType} />

          <Text style={labelMuted}>Date</Text>
          <TouchableOpacity style={styles.dateInput} onPress={() => setShowDatePicker(true)} activeOpacity={0.7}>
            <Text style={styles.dateInputText}>{formatDateFull(mealDate)}</Text>
            <Ionicons name="calendar-outline" size={18} color={tc.textSecondary} />
          </TouchableOpacity>

          <Text style={labelMuted}>Food Items</Text>
          {savedFoods.length > 0 ? (
            <View style={styles.savedRow}>
              {savedFoods.map((food) => (
                <TouchableOpacity
                  key={food.id}
                  style={styles.savedChip}
                  onPress={() => addSavedFood(food)}
                  activeOpacity={0.75}
                  accessibilityLabel={`Add ${food.name}`}
                >
                  <Ionicons name="bookmark-outline" size={11} color={tc.protein} />
                  <Text style={styles.savedChipText} numberOfLines={1}>{food.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {foodItems.map((item, i) => (
            <View key={i} style={styles.foodCard}>
              <View style={styles.foodHeader}>
                <View style={styles.foodIndexWell}>
                  <Text style={styles.foodIndex}>{i + 1}</Text>
                </View>
                <TextInput
                  style={styles.foodNameInput}
                  value={item.name}
                  onChangeText={(v) => updateFoodItem(i, 'name', v)}
                  onFocus={kbOnFocus}
                  placeholder="Food name"
                  placeholderTextColor={tc.textMuted}
                />
                <Text style={styles.foodKcal}>{Math.round(item.calories || 0)}</Text>
                <View style={styles.foodReorder}>
                  <TouchableOpacity
                    onPress={() => moveFoodRow(i, -1)}
                    disabled={i === 0}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    accessibilityLabel="Move item up"
                  >
                    <Ionicons name="chevron-up" size={16} color={i === 0 ? tc.textMuted : tc.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => moveFoodRow(i, 1)}
                    disabled={i === foodItems.length - 1}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    accessibilityLabel="Move item down"
                  >
                    <Ionicons
                      name="chevron-down"
                      size={16}
                      color={i === foodItems.length - 1 ? tc.textMuted : tc.textSecondary}
                    />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  onPress={() => removeFoodRow(i)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityLabel="Remove item"
                >
                  <Ionicons name="close-circle" size={20} color={tc.attention} />
                </TouchableOpacity>
              </View>

              <View style={styles.foodQtyRow}>
                <View style={styles.qtyField}>
                  <Text style={styles.qtyLabel}>QUANTITY</Text>
                  <TextInput
                    style={styles.qtyInput}
                    value={item.quantity}
                    onChangeText={(v) => updateFoodItem(i, 'quantity', v)}
                    onFocus={kbOnFocus}
                    placeholder="200g"
                    placeholderTextColor={tc.textMuted}
                    textAlign="center"
                  />
                </View>
                <View style={styles.nutriGrid}>
                  {NUTRI_FIELDS.map((f) => (
                    <NutrientField
                      key={f.key}
                      label={f.label}
                      color={f.color}
                      value={(item as any)[f.key] ? String((item as any)[f.key]) : ''}
                      onChangeText={(v) => updateFoodItem(i, f.key, v)}
                      onFocus={kbOnFocus}
                    />
                  ))}
                </View>
              </View>
            </View>
          ))}

          <TouchableOpacity style={styles.addItemBtn} onPress={addFoodRow} activeOpacity={0.75}>
            <Ionicons name="add" size={16} color={tc.protein} />
            <Text style={styles.addItemText}>Add another item</Text>
          </TouchableOpacity>

          <Text style={labelMuted}>Notes</Text>
          <TextInput
            style={styles.notesInput}
            value={mealNotes}
            onChangeText={setMealNotes}
            onFocus={kbOnFocus}
            placeholder="Optional notes…"
            placeholderTextColor={tc.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          {isEdit ? (
            <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete} activeOpacity={0.7}>
              <Ionicons name="trash-outline" size={16} color={tc.attention} />
              <Text style={styles.deleteBtnText}>Delete meal</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>

        {/* Sticky footer — live totals + save */}
        <View style={styles.footer}>
          <View style={styles.footerTotals}>
            <Text style={styles.footerKcal}>{Math.round(totals.calories)} kcal</Text>
            <Text style={styles.footerMacros}>
              {Math.round(totals.protein)}g P · {Math.round(totals.carbs)}g C · {Math.round(totals.fat)}g F
            </Text>
          </View>
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave} activeOpacity={0.85}>
            <Ionicons name="checkmark" size={16} color={tc.onAction} />
            <Text style={styles.saveBtnText}>{isEdit ? 'Update' : 'Save meal'}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <CalendarPicker
        visible={showDatePicker}
        selected={new Date(mealDate + 'T12:00:00')}
        onSelect={(d) => {
          setMealDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
          setShowDatePicker(false);
        }}
        onClose={() => setShowDatePicker(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerSaveWell: {
    width: 40,
    height: 40,
    borderRadius: tr.DEFAULT,
    backgroundColor: tc.action,
    alignItems: 'center',
    justifyContent: 'center',
  },

  dateInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    height: 52,
    paddingHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  dateInputText: { color: tc.textPrimary, fontSize: 15, fontWeight: '600' },

  foodCard: { ...card, padding: 14, gap: 12 },
  foodHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foodIndexWell: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: tc.proteinBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foodIndex: { fontSize: 12, fontWeight: '800', color: tc.protein },
  foodKcal: {
    fontSize: 12,
    fontWeight: '700',
    color: tc.textSecondary,
    fontVariant: ['tabular-nums'],
    minWidth: 30,
    textAlign: 'right',
  },
  foodReorder: { gap: 2 },
  savedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  savedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: tr.DEFAULT,
    backgroundColor: tc.proteinBg,
    maxWidth: '100%',
  },
  savedChipText: { fontSize: 11, fontWeight: '600', color: tc.textPrimary, flexShrink: 1 },
  foodNameInput: {
    flex: 1,
    height: 42,
    paddingHorizontal: 12,
    color: tc.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    backgroundColor: wellBg(0.05),
    borderRadius: tr.sm,
  },
  foodQtyRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  qtyField: { width: 88, gap: 4 },
  qtyLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: tc.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  qtyInput: {
    height: 38,
    paddingHorizontal: 10,
    color: tc.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: wellBg(0.05),
    borderRadius: tr.sm,
    textAlign: 'center',
  },
  nutriGrid: { flex: 1, flexDirection: 'row', gap: 5 },

  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.borderFocus,
    borderRadius: tr.lg,
    borderStyle: 'dashed',
  },
  addItemText: { fontSize: 13, color: tc.protein, fontWeight: '600' },

  notesInput: {
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    minHeight: 80,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: tc.textPrimary,
    fontSize: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },

  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    marginTop: 2,
  },
  deleteBtnText: { fontSize: 14, color: tc.attention, fontWeight: '600' },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: ts.gutter,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
    backgroundColor: tc.canvas,
  },
  footerTotals: { flex: 1, gap: 1 },
  footerKcal: { fontSize: 16, fontWeight: '800', color: tc.textPrimary },
  footerMacros: { fontSize: 11, color: tc.textMuted, fontWeight: '600' },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: tc.action,
    paddingVertical: 14,
    paddingHorizontal: 26,
    borderRadius: tr.lg,
  },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: tc.onAction },
});
