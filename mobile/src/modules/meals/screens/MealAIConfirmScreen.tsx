/**
 * MealAIConfirmScreen — AI meal analysis from photo/text with item-level
 * confirmation before logging.
 *
 * Describe flow (no photo, no prefilled text) opens on a single prompt
 * card — no reply composer until the AI has analysed something. All AI
 * calls are wrapped so a failure lands in the message bubble, never as an
 * unhandled rejection; items are normalized at the service boundary.
 */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useMealStore, MealFoodItem, MealLogEntry, SavedFood } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import {
  analyzeMealImage,
  analyzeMealText,
  normalizeMealItems,
  ConversationTurn,
} from '../../../services/aiServices';
import { gramsFromQuantity, per100gFrom, scaleMacros, type MacroSet } from '../nutrition';
import { tc, ts, tr, card } from '../../../shared/theme/tracend';
import { mc, ox } from '../../../shared/theme/meridian';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';
import { KeyboardRisingComposer } from '../../../shared/components/KeyboardRisingComposer';
import VoiceMicButton from '../../../shared/components/VoiceMicButton';
import { getTodayDateString } from '../../../shared/istDate';
import { MEAL_CONTEXTUAL_STRINGS } from '../voiceVocab';
import { findPreviousMealSuggestions } from '../prevMealSuggestion';
import {
  MealHeader,
  MealTypeSelector,
  MacroBar,
  NutrientField,
  DESCRIBE_EXAMPLES,
  MEAL_META,
  mealChromeStyles,
  type MealType,
} from '../components/MealUI';
import { wellBg } from '../mealTheme';

type RouteParams = {
  MealAIConfirm: {
    imageBase64?: string;
    textDescription?: string;
    mealType?: MealType;
    date?: string;
  };
};

const NUTRI_FIELDS: { label: string; key: 'calories' | 'protein' | 'carbs' | 'fat'; color: string }[] = [
  { label: 'Cal', key: 'calories', color: tc.calories },
  { label: 'Protein', key: 'protein', color: tc.protein },
  { label: 'Carbs', key: 'carbs', color: tc.carbs },
  { label: 'Fat', key: 'fat', color: tc.fat },
];

/**
 * The AI's values become per-100g facts when its quantity carries a weight
 * ("200g", "1 cup (240ml)"): the weight can then be changed and the macros
 * follow exactly, instead of being re-estimated.
 */
function withLabelBasis(items: MealFoodItem[]): MealFoodItem[] {
  return items.map((it) => {
    if (it.per100g) return it;
    const grams = gramsFromQuantity(it.quantity);
    if (grams == null || grams <= 0) return it;
    const per100g = per100gFrom(
      { calories: it.calories, protein: it.protein, carbs: it.carbs, fat: it.fat },
      grams,
    );
    return { ...it, per100g, grams };
  });
}

/** Short per-100g field labels: the four fields must stay on one line. */
const PER_100_SHORT: Record<'calories' | 'protein' | 'carbs' | 'fat', string> = {
  calories: 'Cal',
  protein: 'P',
  carbs: 'C',
  fat: 'F',
};

export default function MealAIConfirmScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'MealAIConfirm'>>();
  const { imageBase64, textDescription, mealType: initialMealType, date: paramDate } = route.params || {};
  const { user } = useAuth();
  const entries = useMealStore((s) => s.entries);
  const addEntry = useMealStore((s) => s.addEntry);
  const dailyCalorieTarget = useMealStore((s) => s.dailyCalorieTarget) || 0;
  const dailyProteinTarget = useMealStore((s) => s.dailyProteinTarget) || 0;
  const dailyCarbsTarget = useMealStore((s) => s.dailyCarbsTarget) || 0;
  const dailyFatTarget = useMealStore((s) => s.dailyFatTarget) || 0;
  const savedFoods = useMealStore((s) => s.savedFoods) || [];
  const saveFood = useMealStore((s) => s.saveFood);
  const removeSavedFood = useMealStore((s) => s.removeSavedFood);

  const [mealType, setMealType] = useState<MealType>(initialMealType || 'lunch');
  const [items, setItems] = useState<MealFoodItem[]>([]);
  const [aiMessage, setAiMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [notes, setNotes] = useState('');
  const [conversation, setConversation] = useState<ConversationTurn[]>([]);
  const [estimatingIndex, setEstimatingIndex] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();

  const initialAnalysisDone = useRef(false);
  const submittedTextRef = useRef(textDescription || '');
  const [inputText, setInputText] = useState('');
  const [describeDictating, setDescribeDictating] = useState(false);
  const [voiceHint, setVoiceHint] = useState('');

  const hasAnalysis = conversation.length > 0 || items.length > 0;

  // Previous same-meal entries while entering: ready-to-submit descriptions
  // from the last week, newest first (still editable after a tap).
  const entryDateStr = paramDate ? paramDate.slice(0, 10) : getTodayDateString();
  const prevSuggestions = useMemo(
    () => findPreviousMealSuggestions(entries ?? [], entryDateStr, mealType),
    [entries, entryDateStr, mealType]
  );
  const isDescribeEmpty = !imageBase64 && !textDescription && !hasAnalysis;

  useEffect(() => {
    if (initialAnalysisDone.current) return;
    initialAnalysisDone.current = true;
    runInitialAnalysis();
  }, []);

  const runInitialAnalysis = async () => {
    setLoading(true);
    try {
      let result;
      if (imageBase64) {
        result = await analyzeMealImage(imageBase64);
      } else if (textDescription) {
        result = await analyzeMealText(textDescription);
      } else {
        return;
      }
      setItems(withLabelBasis(normalizeMealItems(result.items)));
      setAiMessage(result.message || '');
      setConversation([{ role: 'assistant', content: result.message || '' }]);
    } catch (e: any) {
      setAiMessage(`AI service error: ${e?.message || 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSendReply = async () => {
    const text = replyText.trim();
    if (!text || sending) return;
    setReplyText('');
    setSending(true);
    try {
      const updatedConversation: ConversationTurn[] = [
        ...conversation,
        { role: 'user', content: text },
      ];
      let result;
      if (imageBase64) {
        result = await analyzeMealImage(imageBase64, updatedConversation);
      } else if (submittedTextRef.current) {
        result = await analyzeMealText(submittedTextRef.current, updatedConversation);
      } else {
        // Nothing analysed yet — treat the reply as the description itself.
        submittedTextRef.current = text;
        result = await analyzeMealText(text);
      }
      const nextItems = withLabelBasis(normalizeMealItems(result.items));
      if (nextItems.length > 0) {
        // Merge instead of wholesale replace: fewer items than staged means
        // a removal was requested — replace. Otherwise replace matching
        // items (same name+quantity) and append new ones.
        setItems((prev) => {
          if (prev.length === 0 || nextItems.length < prev.length) return nextItems;
          const merged = [...prev];
          for (const it of nextItems) {
            const idx = merged.findIndex(
              (m) =>
                m.name.trim().toLowerCase() === it.name.trim().toLowerCase() &&
                (m.quantity || '').trim().toLowerCase() === (it.quantity || '').trim().toLowerCase()
            );
            if (idx >= 0) merged[idx] = it;
            else merged.push(it);
          }
          return merged;
        });
      }
      setAiMessage(result.message || '');
      setConversation([...updatedConversation, { role: 'assistant', content: result.message || '' }]);
    } catch (e: any) {
      setAiMessage(`AI service error: ${e?.message || 'Unknown error'}`);
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 200);
    }
  };

  const handleSubmitText = async () => {
    const text = inputText.trim();
    if (!text || sending || describeDictating) return;
    submittedTextRef.current = text;
    setSending(true);
    setInputText('');
    try {
      const result = await analyzeMealText(text);
      setItems(withLabelBasis(normalizeMealItems(result.items)));
      setAiMessage(result.message || '');
      setConversation([{ role: 'assistant', content: result.message || '' }]);
    } catch (e: any) {
      setAiMessage(`AI service error: ${e?.message || 'Unknown error'}`);
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 200);
    }
  };

  const handleReestimate = async (index: number) => {
    const item = items[index];
    if (!item?.name.trim() || estimatingIndex !== null) return;
    setEstimatingIndex(index);
    try {
      const prompt = `Re-estimate nutrition for this single food item. Return ONLY the JSON object - no other text:
{
  "items": [
    {
      "name": "${item.name}",
      "quantity": "${item.quantity}",
      "calories": 0,
      "protein": 0,
      "carbs": 0,
      "fat": 0
    }
  ],
  "message": "",
  "hasQuestions": false,
  "isComplete": true
}

Food to estimate: ${item.name}${item.quantity ? ` (${item.quantity})` : ''}.
Estimate realistic nutrition values for this specific item.`;

      const result = await analyzeMealText(prompt);
      const next = withLabelBasis(normalizeMealItems(result.items));
      if (next.length > 0) {
        setItems((prev) => {
          if (!prev[index]) return prev;
          const updated = [...prev];
          const base = prev[index];
          if (base.per100g != null) {
            // Keep the weight the user set; a new estimate only moves the
            // per-100g values.
            const grams = base.grams ?? 100;
            const per100g = per100gFrom(next[0], grams);
            updated[index] = {
              ...base,
              name: next[0].name || base.name,
              per100g,
              ...scaleMacros(per100g, grams),
            };
          } else {
            updated[index] = { ...base, ...next[0] };
          }
          return updated;
        });
      }
    } catch {
      // Keep the current values — re-estimate is best-effort.
    } finally {
      setEstimatingIndex(null);
    }
  };

  const updateItem = (index: number, field: keyof MealFoodItem, value: string | number) => {
    setItems((prev) => {
      const updated = [...prev];
      if (!updated[index]) return prev;
      (updated[index] as any)[field] = value;
      return updated;
    });
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const addItem = () => {
    setItems((prev) => [...prev, { name: '', quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 }]);
  };

  /** Weight changed: the macros follow the per-100g values exactly. */
  const setItemWeight = (index: number, grams: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index || !it.per100g) return it;
        return { ...it, grams, ...scaleMacros(it.per100g, grams) };
      }),
    );
  };

  /** A per-100g value changed: re-scale at the item's current weight. */
  const updatePer100g = (index: number, key: keyof MacroSet, value: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index || !it.per100g) return it;
        const per100g = { ...it.per100g, [key]: value };
        return { ...it, per100g, ...scaleMacros(per100g, it.grams ?? 100) };
      }),
    );
  };

  /** Switch an item to label mode: its current values become per 100 g. */
  const enableLabelMode = (index: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it;
        const grams = gramsFromQuantity(it.quantity) ?? 100;
        const per100g = per100gFrom(it, grams);
        return { ...it, per100g, grams, ...scaleMacros(per100g, grams) };
      }),
    );
  };

  /** Back to a free portion; the values stay, the per-100g basis is dropped. */
  const clearLabelMode = (index: number) => {
    setItems((prev) =>
      prev.map((it, i) => (i === index ? { ...it, per100g: undefined, grams: undefined } : it)),
    );
  };

  /** Keep this item's per-100g values for the next meal. */
  const saveItemFood = (index: number) => {
    const it = items[index];
    if (!it?.name.trim()) return;
    const per100g = it.per100g ?? per100gFrom(it, gramsFromQuantity(it.quantity) ?? 100);
    saveFood(it.name, per100g);
  };

  /** Is this name already in the saved foods (case-insensitive)? */
  const isFoodSaved = (name: string) =>
    savedFoods.some((f) => f.name.trim().toLowerCase() === name.trim().toLowerCase());

  /** Re-use a saved food at 100 g; the weight is editable right away. */
  const addSavedFood = (food: SavedFood) => {
    setItems((prev) => [
      ...prev,
      {
        name: food.name,
        quantity: '100g',
        per100g: food.per100g,
        grams: 100,
        ...scaleMacros(food.per100g, 100),
      },
    ]);
  };

  const handleConfirm = () => {
    const validItems = items.filter((f) => f.name.trim());
    if (validItems.length === 0) {
      Alert.alert('Nothing to log', 'Add at least one food item first.');
      return;
    }
    const entry: Omit<MealLogEntry, 'id'> = {
      date: paramDate ? new Date(paramDate + 'T12:00:00+05:30').toISOString() : new Date().toISOString(),
      mealType,
      items: validItems,
      notes: notes.trim(),
    };
    addEntry(entry, user?.id);
    navigation.goBack();
  };

  const totalCal = items.reduce((s, i) => s + (i.calories || 0), 0);
  const totalProt = items.reduce((s, i) => s + (i.protein || 0), 0);
  const totalCarbs = items.reduce((s, i) => s + (i.carbs || 0), 0);
  const totalFat = items.reduce((s, i) => s + (i.fat || 0), 0);
  const totals = [
    { label: 'Calories', value: totalCal, unit: 'kcal', target: dailyCalorieTarget, color: tc.calories },
    { label: 'Protein', value: totalProt, unit: 'g', target: dailyProteinTarget, color: tc.protein },
    { label: 'Carbs', value: totalCarbs, unit: 'g', target: dailyCarbsTarget, color: tc.carbs },
    { label: 'Fat', value: totalFat, unit: 'g', target: dailyFatTarget, color: tc.fat },
  ];

  // The saved per-100g foods: tap re-adds one at 100 g with an editable weight.
  const savedFoodsCard =
    savedFoods.length > 0 ? (
      <View style={styles.savedCard}>
        <View style={styles.savedHead}>
          <Text style={styles.sectionLabel}>My foods</Text>
          <Text style={styles.savedHint}>tap to add · 100 g</Text>
        </View>
        {savedFoods.map((f) => (
          <View key={f.id} style={styles.savedRow}>
            <TouchableOpacity
              style={styles.savedMain}
              onPress={() => addSavedFood(f)}
              activeOpacity={0.7}
              accessibilityLabel={`Add ${f.name}`}
            >
              <Text style={styles.savedName} numberOfLines={1}>{f.name}</Text>
              <Text style={styles.savedMeta} numberOfLines={1}>
                {f.per100g.calories} kcal · {f.per100g.protein}P · {f.per100g.carbs}C · {f.per100g.fat}F / 100g
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => removeSavedFood(f.id)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={`Remove ${f.name}`}
            >
              <Ionicons name="trash-outline" size={15} color={tc.textMuted} />
            </TouchableOpacity>
          </View>
        ))}
      </View>
    ) : null;

  return (
    <SafeAreaView style={mealChromeStyles.container}>
      <MealHeader
        title="Confirm meal"
        subtitle={isDescribeEmpty ? 'Describe it — AI estimates the macros' : undefined}
        right={<Ionicons name="sparkles" size={18} color={tc.protein} />}
      />

      {/* No KeyboardAvoidingView padding: Android adjustResize + the
          keyboard-rising composer own the lift (padding would double it). */}
      <KeyboardAvoidingView style={styles.flex}>
        <ScrollView
          ref={(node) => {
            kbScrollRef.current = node;
            (scrollRef as any).current = node;
          }}
          onScroll={kbOnScroll}
          scrollEventThrottle={16}
          contentContainerStyle={mealChromeStyles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <MealTypeSelector value={mealType} onChange={setMealType} />

          {imageBase64 ? (
            <View style={styles.imagePreview}>
              <Image
                source={{ uri: `data:image/jpeg;base64,${imageBase64}` }}
                style={styles.mealImage}
                resizeMode="cover"
              />
            </View>
          ) : null}

          {/* Describe flow — the single entry point before any analysis */}
          {isDescribeEmpty && !loading ? (
            <View style={styles.describeCard}>
              <View style={styles.describeHead}>
                <View style={styles.describeIconWell}>
                  <Ionicons name="text-outline" size={18} color={tc.amber} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.describeTitle}>What did you eat?</Text>
                </View>
              </View>
              <View style={styles.describeInputWrap}>
                <TextInput
                  style={[styles.describeInput, styles.describeInputPad]}
                  value={inputText}
                  onChangeText={(v) => {
                    setInputText(v);
                    if (voiceHint) setVoiceHint('');
                  }}
                  onFocus={kbOnFocus}
                  placeholder={
                    describeDictating
                      ? 'Listening… speak your meal'
                      : '"Rice with dal, 2 chapatis and paneer curry"'
                  }
                  placeholderTextColor={tc.textMuted}
                  multiline
                  maxLength={500}
                  textAlignVertical="top"
                />
                <VoiceMicButton
                  style={styles.describeMic}
                  value={inputText}
                  onChangeText={setInputText}
                  maxLength={500}
                  contextualStrings={MEAL_CONTEXTUAL_STRINGS}
                  disabled={sending}
                  onError={setVoiceHint}
                  onListeningChange={setDescribeDictating}
                  accessibilityLabel="Dictate meal description"
                />
              </View>
              {voiceHint ? <Text style={styles.voiceHint}>{voiceHint}</Text> : null}
              {prevSuggestions.length > 0 ? (
                <View style={styles.prevMealList}>
                  {prevSuggestions.map((s) => (
                    <TouchableOpacity
                      key={`${s.dateStr}:${s.description}`}
                      style={styles.prevMealCard}
                      onPress={() => setInputText(s.description)}
                      activeOpacity={0.8}
                      accessibilityLabel={`Use the meal from ${s.label}`}
                    >
                      <View style={styles.prevMealHead}>
                        <Ionicons name="time-outline" size={14} color={tc.amber} />
                        <Text style={styles.prevMealLabel}>
                          {s.label.toUpperCase()} · {MEAL_META[mealType].label.toUpperCase()}
                        </Text>
                        {s.calories > 0 ? (
                          <Text style={styles.prevMealMeta}>{s.calories} kcal</Text>
                        ) : null}
                      </View>
                      <Text style={styles.prevMealText} numberOfLines={2}>
                        {s.description}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              <View style={styles.exampleRow}>
                {DESCRIBE_EXAMPLES.map((ex) => (
                  <TouchableOpacity
                    key={ex}
                    style={styles.exampleChip}
                    onPress={() => setInputText(ex)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.exampleChipText} numberOfLines={1}>{ex}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                style={[
                  styles.describeSubmitBtn,
                  (!inputText.trim() || sending || describeDictating) && styles.btnDisabled,
                ]}
                onPress={handleSubmitText}
                disabled={!inputText.trim() || sending || describeDictating}
                activeOpacity={0.85}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={tc.onAction} />
                ) : describeDictating ? (
                  <>
                    <Ionicons name="mic" size={16} color={tc.onAction} />
                    <Text style={styles.describeSubmitText}>Listening…</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="sparkles" size={16} color={tc.onAction} />
                    <Text style={styles.describeSubmitText}>Analyse with AI</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          {items.length === 0 ? savedFoodsCard : null}

          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={tc.protein} />
              <Text style={styles.loadingText}>AI is analysing your meal…</Text>
            </View>
          ) : aiMessage ? (
            <View style={styles.aiBubble}>
              <View style={styles.aiIconWell}>
                <Ionicons name="sparkles" size={13} color={tc.protein} />
              </View>
              <Text style={styles.aiText}>{aiMessage}</Text>
            </View>
          ) : null}

          {items.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>Detected items</Text>
              {items.map((item, i) => (
                <View key={i} style={styles.itemCard}>
                  <View style={styles.itemNameRow}>
                    <Text style={styles.itemIndex}>{i + 1}</Text>
                    <TextInput
                      style={styles.itemNameInput}
                      value={item.name}
                      onChangeText={(v) => updateItem(i, 'name', v)}
                      onFocus={kbOnFocus}
                      placeholder="Food name"
                      placeholderTextColor={tc.textMuted}
                    />
                    <TouchableOpacity
                      style={styles.iconWell}
                      onPress={() => handleReestimate(i)}
                      disabled={estimatingIndex === i}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityLabel="Re-estimate with AI"
                    >
                      {estimatingIndex === i ? (
                        <ActivityIndicator size="small" color={tc.protein} />
                      ) : (
                        <Ionicons name="sparkles-outline" size={15} color={tc.protein} />
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => removeItem(i)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityLabel="Remove item"
                    >
                      <Ionicons name="close-circle" size={20} color={tc.attention} />
                    </TouchableOpacity>
                  </View>

                  {item.per100g ? (
                    <>
                      <View style={styles.itemDetailRow}>
                        <View style={styles.qtyField}>
                          <Text style={styles.nutriLabel}>WEIGHT (g)</Text>
                          <TextInput
                            style={styles.qtyInput}
                            value={item.grams != null ? String(item.grams) : ''}
                            onChangeText={(v) => setItemWeight(i, parseFloat(v) || 0)}
                            onFocus={kbOnFocus}
                            keyboardType="decimal-pad"
                            placeholder="100"
                            placeholderTextColor={tc.textMuted}
                            textAlign="center"
                          />
                        </View>
                        <View style={styles.nutriGroup}>
                          {NUTRI_FIELDS.map((f) => (
                            <NutrientField
                              key={f.key}
                              label={`${PER_100_SHORT[f.key]}/100`}
                              color={f.color}
                              value={
                                item.per100g && item.per100g[f.key] ? String(item.per100g[f.key]) : ''
                              }
                              onChangeText={(v) => updatePer100g(i, f.key, parseFloat(v) || 0)}
                              onFocus={kbOnFocus}
                            />
                          ))}
                        </View>
                      </View>
                      <View style={styles.labelFoot}>
                        <Text style={styles.labelDerived} numberOfLines={1}>
                          {item.grams ?? 0} g → {Math.round(item.calories)} kcal · {item.protein}P ·{' '}
                          {item.carbs}C · {item.fat}F
                        </Text>
                        <TouchableOpacity
                          style={styles.labelAction}
                          onPress={() => saveItemFood(i)}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          accessibilityLabel={
                            isFoodSaved(item.name) ? 'Saved - tap to update' : 'Save this food for later'
                          }
                        >
                          <Ionicons
                            name={isFoodSaved(item.name) ? 'bookmark' : 'bookmark-outline'}
                            size={14}
                            color={isFoodSaved(item.name) ? mc.mint : tc.protein}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.labelAction}
                          onPress={() => clearLabelMode(i)}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          accessibilityLabel="Stop using per 100 grams"
                        >
                          <Ionicons name="close" size={15} color={tc.textMuted} />
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : (
                    <>
                      <View style={styles.itemDetailRow}>
                        <View style={styles.qtyField}>
                          <Text style={styles.nutriLabel}>QUANTITY</Text>
                          <TextInput
                            style={styles.qtyInput}
                            value={item.quantity}
                            onChangeText={(v) => updateItem(i, 'quantity', v)}
                            onFocus={kbOnFocus}
                            placeholder="200g"
                            placeholderTextColor={tc.textMuted}
                            textAlign="center"
                          />
                        </View>
                        <View style={styles.nutriGroup}>
                          {NUTRI_FIELDS.map((f) => (
                            <NutrientField
                              key={f.key}
                              label={f.label}
                              color={f.color}
                              value={(item as any)[f.key] ? String((item as any)[f.key]) : ''}
                              onChangeText={(v) => updateItem(i, f.key, parseFloat(v) || 0)}
                              onFocus={kbOnFocus}
                            />
                          ))}
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.labelChip}
                        onPress={() => enableLabelMode(i)}
                        accessibilityLabel="Enter values per 100 grams"
                      >
                        <Ionicons name="scale-outline" size={13} color={tc.protein} />
                        <Text style={styles.labelChipText}>Per 100 g</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              ))}

              <TouchableOpacity style={styles.addItemBtn} onPress={addItem} activeOpacity={0.75}>
                <Ionicons name="add" size={16} color={tc.protein} />
                <Text style={styles.addItemText}>Add item</Text>
              </TouchableOpacity>

              <View style={styles.summaryCard}>
                <Text style={styles.sectionLabel}>Meal totals</Text>
                {totals.map((t) => (
                  <MacroBar key={t.label} label={t.label.toUpperCase()} value={t.value} unit={t.unit} target={t.target} color={t.color} />
                ))}
              </View>
              <TextInput
                style={styles.notesInput}
                value={notes}
                onChangeText={setNotes}
                onFocus={kbOnFocus}
                placeholder="Notes (optional)"
                placeholderTextColor={tc.textMuted}
              />
            </>
          ) : null}

          {items.length > 0 ? savedFoodsCard : null}
        </ScrollView>

        {/* Reply composer — only once there is an analysis to reply to */}
        {!loading && hasAnalysis ? (
          <KeyboardRisingComposer style={styles.replyRow}>
            <TextInput
              style={styles.replyInput}
              value={replyText}
              onChangeText={setReplyText}
              placeholder="Ask AI to add or change items…"
              placeholderTextColor={tc.textMuted}
              multiline
              maxLength={300}
            />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send"
              style={[styles.sendBtn, (!replyText.trim() || sending) && styles.btnDisabled]}
              onPress={handleSendReply}
              disabled={!replyText.trim() || sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color={tc.onAction} />
              ) : (
                <Ionicons name="arrow-up" size={16} color={tc.onAction} />
              )}
            </TouchableOpacity>
          </KeyboardRisingComposer>
        ) : null}

        <View style={styles.actions}>
          <TouchableOpacity style={styles.cancelBtn} onPress={() => navigation.goBack()} activeOpacity={0.8}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.confirmBtn, (items.length === 0 || loading) && styles.btnDisabled]}
            onPress={handleConfirm}
            disabled={items.length === 0 || loading}
            activeOpacity={0.85}
          >
            <Ionicons name="checkmark" size={16} color={tc.onAction} />
            <Text style={styles.confirmText}>
              {items.length > 0 ? `Log meal · ${Math.round(totalCal)} kcal` : 'Log meal'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },

  imagePreview: { borderRadius: tr.xl, overflow: 'hidden' },
  mealImage: { width: '100%', height: 180 },

  describeCard: {
    ...card,
    borderRadius: 26,
    padding: 18,
    gap: 12,
  },
  describeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  describeIconWell: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: tc.amberDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  describeTitle: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2, color: tc.textPrimary },
  describeSub: { fontSize: 12, color: tc.textMuted, marginTop: 3, lineHeight: 16 },
  describeInput: {
    backgroundColor: wellBg(0.05),
    borderRadius: 18,
    padding: 16,
    color: tc.textPrimary,
    fontSize: 14,
    minHeight: 104,
    lineHeight: 20,
  },
  exampleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  exampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: wellBg(0.05),
  },
  exampleChipText: { fontSize: 11.5, color: tc.textSecondary, fontWeight: '500' },
  describeSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ox.red,
    height: 52,
    borderRadius: 999,
  },
  describeSubmitText: { fontSize: 15, fontWeight: '600', color: ox.white },
  describeInputWrap: { position: 'relative' },
  describeInputPad: { paddingRight: 56 },
  describeMic: { position: 'absolute', right: 8, bottom: 8 },
  voiceHint: { fontSize: 12, color: tc.attention, lineHeight: 16 },
  prevMealList: { gap: 8 },
  prevMealCard: {
    backgroundColor: tc.amberDim,
    borderRadius: 22,
    padding: 14,
    gap: 5,
  },
  prevMealHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prevMealLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: tc.amber,
    flex: 1,
  },
  prevMealUse: { fontSize: 11, fontWeight: '600', color: tc.amber },
  prevMealText: { fontSize: 13, fontWeight: '600', color: tc.textPrimary, lineHeight: 18 },
  prevMealMeta: { fontSize: 11, color: tc.textMuted },
  btnDisabled: { opacity: 0.35 },

  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  loadingText: { fontSize: 13, color: tc.textSecondary },
  aiBubble: {
    flexDirection: 'row',
    gap: 9,
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.borderFocus,
    alignItems: 'flex-start',
  },
  aiIconWell: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: tc.proteinBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  aiText: { flex: 1, fontSize: 13, color: tc.textPrimary, lineHeight: 19 },

  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: tc.textMuted,
    letterSpacing: 0.2,
  },

  itemCard: {
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  itemNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemIndex: {
    fontSize: 12,
    fontWeight: '800',
    color: tc.textMuted,
    width: 18,
    textAlign: 'center',
  },
  itemNameInput: {
    flex: 1,
    height: 40,
    paddingHorizontal: 12,
    color: tc.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    backgroundColor: wellBg(0.05),
    borderRadius: tr.sm,
  },
  iconWell: {
    width: 34,
    height: 34,
    borderRadius: tr.sm,
    backgroundColor: tc.proteinBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemDetailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  qtyField: { width: 76, gap: 4 },
  nutriLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: tc.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  qtyInput: {
    height: 38,
    paddingHorizontal: 6,
    color: tc.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: wellBg(0.05),
    borderRadius: tr.sm,
    textAlign: 'center',
  },
  nutriGroup: { flex: 1, flexDirection: 'row', gap: 5 },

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

  summaryCard: {
    ...card,
    padding: 16,
    gap: 14,
  },
  notesInput: {
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    height: 44,
    paddingHorizontal: 14,
    color: tc.textPrimary,
    fontSize: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },

  // Per-100g mode + the saved-foods list
  labelFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  labelDerived: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: tc.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  labelAction: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: wellBg(0.05),
  },
  labelChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: tc.proteinBg,
  },
  labelChipText: { fontSize: 11, fontWeight: '600', color: tc.protein },
  savedCard: {
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    padding: 14,
    gap: 4,
  },
  savedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  savedHint: { fontSize: 10.5, color: tc.textMuted },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
  },
  savedMain: { flex: 1, gap: 2 },
  savedName: { fontSize: 13.5, fontWeight: '600', color: tc.textPrimary },
  savedMeta: { fontSize: 10.5, color: tc.textMuted, fontVariant: ['tabular-nums'] },

  replyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: ts.gutter,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
    backgroundColor: tc.canvas,
  },
  replyInput: {
    flex: 1,
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: tc.textPrimary,
    fontSize: 13,
    maxHeight: 80,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ox.red,
    alignItems: 'center',
    justifyContent: 'center',
  },

  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: ts.gutter,
    paddingVertical: 12,
    backgroundColor: tc.canvas,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    borderRadius: 999,
    backgroundColor: tc.surface,
  },
  cancelText: { fontSize: 15, fontWeight: '600', color: tc.textSecondary },
  confirmBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 52,
    borderRadius: 999,
    backgroundColor: ox.red,
  },
  confirmText: { fontSize: 15, fontWeight: '600', color: ox.white },
});
