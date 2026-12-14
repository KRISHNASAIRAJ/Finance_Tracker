/**
 * AddExpenseScreen — the Add transaction screen (expense and income).
 *
 * Redesigned to the Meridian v2 reference: expense/income segmented control,
 * a 48sp amount entry with quick-add chips, a name field with recent names,
 * sky/mint date-time fields, payment mode (UPI / Card, or account for
 * income), per-category tinted chips, notes and the slide-to-add track with
 * a red knob. All transaction logic is unchanged.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr, alpha } from '../../../shared/theme/meridian';
import {
  IconTile,
  Label,
  PressScale,
  Rise,
  Screen,
  Toggle,
  TopBar,
} from '../../../shared/components/meridian';
import { useFinanceStore } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  autoDetectCategory,
  getCategoryColor,
  rankCategoriesByUsage,
} from '../../../shared/categoryMap';
import { learnedCategory, suggestForName } from '../categoryLearning';
import { FinanceStackParamList } from '../../../navigation/RootNavigator';
import DateTimePicker from '../../../shared/components/DateTimePicker';
import CategoryIcon from '../../../shared/CategoryIcon';
import SlideToUnlock from '../../../shared/components/SlideToUnlock';
import useReducedMotion from '../../../shared/components/meridian/useReducedMotion';
import * as ImagePicker from 'expo-image-picker';
import { scanReceiptImage, mapScanToFormPatch, type ReceiptFormPatch } from '../receiptScan';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';
import { sanitizeMoneyInput } from '../../../shared/moneyInput';
import { IS_LIGHT } from '../../../shared/theme/themeMode';

type NavigationProp = NativeStackNavigationProp<FinanceStackParamList, 'AddExpense'>;

const QUICK_ADD = {
  expense: [100, 500, 1000],
  income: [500, 1000, 5000],
} as const;

export default function AddExpenseScreen() {
  const navigation = useNavigation<NavigationProp>();
  const addTransaction = useFinanceStore((state) => state.addTransaction);
  const accounts = useFinanceStore((state) => state.accounts);
  const cards = useFinanceStore((state) => state.cards);
  const wallets = useFinanceStore((state) => state.wallets);
  const editAccountBalance = useFinanceStore((state) => state.editAccountBalance);
  const editCard = useFinanceStore((state) => state.editCard);
  const setWalletAmount = useFinanceStore((state) => state.setWalletAmount);
  const categoryBudgets = useFinanceStore((state) => state.categoryBudgets);
  const transactions = useFinanceStore((state) => state.transactions);
  const { user } = useAuth();

  const [amount, setAmount] = useState('');
  const [expenseName, setExpenseName] = useState('');
  const [notes, setNotes] = useState('');
  const [transactionType, setTransactionType] = useState<'expense' | 'income'>('expense');
  const [selectedCategory, setSelectedCategory] = useState(EXPENSE_CATEGORIES[0].name);
  const [isManualCategory, setIsManualCategory] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showDateTimePicker, setShowDateTimePicker] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'upi' | 'card' | 'wallet'>('card');
  const [selectedPaymentAccount, setSelectedPaymentAccount] = useState<string>('');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  // Off by default: saving a transaction never moves money unless asked.
  const [deductFromBalance, setDeductFromBalance] = useState(false);
  const [showPaymentDropdown, setShowPaymentDropdown] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannedInfo, setScannedInfo] = useState<{ uri?: string; merchant: string } | null>(null);

  const reduced = useReducedMotion();
  const caretBlink = useRef(new Animated.Value(1)).current;
  // Keep the focused field above the keyboard (this screen owns its
  // ScrollView inside a non-scrolling Screen, so it needs the hook).
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();
  const amountRef = useRef<TextInput>(null);
  const nameRef = useRef<TextInput>(null);
  const notesRef = useRef<TextInput>(null);

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(caretBlink, { toValue: 0, duration: 500, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(caretBlink, { toValue: 1, duration: 500, easing: Easing.linear, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, caretBlink]);

  const isExpense = transactionType === 'expense';
  const accent = isExpense ? mc.red : mc.mint;
  const iconAccent = isExpense ? mc.sky : mc.mint;

  // Default to the Slice card when available (or the first card)
  const defaultCardId = cards.find((c) => c.name.toLowerCase().includes('slice'))?.id
    ?? cards[0]?.id
    ?? '';
  const effectiveCardId = selectedPaymentAccount || defaultCardId;
  const selectedCard = cards.find((c) => c.id === effectiveCardId);
  const daysUntilDue = selectedCard?.dueDate
    ? Math.max(0, Math.ceil((new Date(selectedCard.dueDate).getTime() - Date.now()) / 86400000))
    : null;
  const primaryAccount =
    accounts.find((a) => a.id === selectedPaymentAccount) ?? accounts[0];
  const selectedWallet = wallets.find((w) => w.id === selectedWalletId);

  // Most-used categories first (ranked from the user's own history), so the
  // six visible chips are always the ones they reach for most.
  const categoriesList = useMemo(
    () => rankCategoriesByUsage(isExpense ? EXPENSE_CATEGORIES : INCOME_CATEGORIES, transactions, transactionType),
    [isExpense, transactionType, transactions],
  );
  const VISIBLE_CATEGORIES = 6;
  const shownCategories = categoriesExpanded ? categoriesList : categoriesList.slice(0, VISIBLE_CATEGORIES);

  const handleNameChange = (name: string) => {
    setExpenseName(name);
    if (!isManualCategory) {
      // What the user chose last time for this name beats the keyword rules.
      setSelectedCategory(
        learnedCategory(name, transactions, transactionType) ?? autoDetectCategory(name, transactionType),
      );
    }
  };

  const handleTypeChange = (type: 'expense' | 'income') => {
    setTransactionType(type);
    setIsManualCategory(false);
    const cats = rankCategoriesByUsage(type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES, transactions, type);
    setSelectedCategory(
      expenseName
        ? (learnedCategory(expenseName, transactions, type) ?? autoDetectCategory(expenseName, type))
        : cats[0].name,
    );
  };

  const handleCategorySelect = (cat: string) => {
    setSelectedCategory(cat);
    setIsManualCategory(true);
  };

  const handleQuickAdd = (add: number) => {
    const cur = parseFloat(amount);
    const next = (isNaN(cur) ? 0 : cur) + add;
    setAmount(String(Number(next.toFixed(2))));
  };

  // Receipt scan: photo → AI-read fields → pre-filled form the user can
  // edit freely (SAFETY.md Use Case F). Nothing saves until submit.
  const applyScanPatch = (patch: ReceiptFormPatch, uri?: string) => {
    if (!isExpense) handleTypeChange('expense');
    setAmount(patch.amount);
    if (patch.name) setExpenseName(patch.name);
    setNotes(patch.notes);
    setSelectedCategory(patch.category);
    setIsManualCategory(true);
    if (patch.date) setSelectedDate(patch.date);
    if (patch.paymentMode) setPaymentMode(patch.paymentMode);
    setScannedInfo({ uri, merchant: patch.name });
  };

  const runReceiptScan = async (asset: ImagePicker.ImagePickerAsset) => {
    if (!asset.base64) return;
    setScanning(true);
    try {
      const raw = await scanReceiptImage(asset.base64);
      const patch = mapScanToFormPatch(raw);
      if (!patch) {
        Alert.alert(
          "Couldn't read that receipt",
          'No clear total was found in that photo. Try a sharper, straighter photo — or just type the expense below.',
        );
        return;
      }
      applyScanPatch(patch, asset.uri);
    } catch (e) {
      Alert.alert("Couldn't scan the receipt", e instanceof Error ? e.message : 'Please try again or enter the expense manually.');
    } finally {
      setScanning(false);
    }
  };

  const pickFromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access in Settings to scan a receipt photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true });
    if (!result.canceled && result.assets[0]) void runReceiptScan(result.assets[0]);
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photo permission needed', 'Allow photo access in Settings to pick a receipt image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.5, base64: true });
    if (!result.canceled && result.assets[0]) void runReceiptScan(result.assets[0]);
  };

  const handleScanPress = () => {
    if (scanning) return;
    Alert.alert(
      'Scan receipt',
      'Take a photo of the bill or pick one from your gallery. Meridian reads the total, shop and date — then you check and edit everything before saving.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Camera', onPress: () => void pickFromCamera() },
        { text: 'Gallery', onPress: () => void pickFromGallery() },
      ],
    );
  };

  // Recent names — the three most-used expense names, newest as tiebreak.
  // Derived on-device from your own transaction history.
  const recentNames = useMemo(() => {
    const counts = new Map<string, { count: number; last: number }>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const name = (tx.notes ?? '').split(' — ')[0].trim();
      if (name.length < 2 || name.length > 24) continue;
      const cur = counts.get(name) ?? { count: 0, last: 0 };
      cur.count += 1;
      cur.last = Math.max(cur.last, new Date(tx.date).getTime() || 0);
      counts.set(name, cur);
    }
    return [...counts.entries()]
      .sort((a, b) => (b[1].count - a[1].count) || (b[1].last - a[1].last))
      .slice(0, 3)
      .map(([name]) => name);
  }, [transactions]);

  // What the last transaction with this name looked like: price, category and
  // note. Tapping a chip fills just that field; the date always stays today.
  const nameSuggestion = useMemo(
    () => suggestForName(expenseName, transactions, transactionType),
    [expenseName, transactions, transactionType],
  );

  const handleSubmit = () => {
    const rawVal = parseFloat(amount);
    if (isNaN(rawVal) || rawVal <= 0) { alert('Please enter a valid amount'); return; }
    if (!expenseName.trim()) { alert('Please enter an expense/income name'); return; }

    const amountInPaise = Math.round(rawVal * 100);
    const paymentTarget = paymentMode === 'upi'
      ? (accounts.find((a) => a.id === selectedPaymentAccount)?.title || 'UPI')
      : paymentMode === 'wallet'
        ? (selectedWallet?.name || 'Wallet')
        : (cards.find((c) => c.id === effectiveCardId)?.name || 'Card');
    const newId = addTransaction({
      type: transactionType,
      amount: amountInPaise,
      currency: 'INR',
      category: selectedCategory,
      notes: expenseName.trim() + (notes.trim() ? ` — ${notes.trim()}` : ''),
      source: 'manual',
      date: selectedDate.toISOString(),
      paymentMode: `${paymentMode}:${paymentTarget}`,
    }, user?.id);

    // Optional balance update from the same save: the toggle decides whether
    // this transaction moves money, and the remaining amount is recomputed
    // from the current balance.
    if (isExpense && deductFromBalance) {
      if (paymentMode === 'upi' && selectedPaymentAccount) {
        const acc = accounts.find((a) => a.id === selectedPaymentAccount);
        if (acc) editAccountBalance(acc.id, Math.max(0, acc.amount - amountInPaise), user?.id);
      } else if (paymentMode === 'card' && effectiveCardId) {
        const card = cards.find((c) => c.id === effectiveCardId);
        if (card) {
          editCard(card.id, {
            balance: card.balance + amountInPaise,
            currentOutstanding: (card.currentOutstanding ?? card.balance) + amountInPaise,
          }, user?.id);
        }
      } else if (paymentMode === 'wallet' && selectedWalletId) {
        const w = wallets.find((x) => x.id === selectedWalletId);
        if (w) setWalletAmount(w.id, Math.max(0, w.amount - amountInPaise), user?.id);
      }
    }

    navigation.replace('ExpenseConfirmation', { transactionId: newId });
  };

  const selectedCatObj = categoriesList.find((c) => c.name === selectedCategory) || categoriesList[0];

  // Category limit warning — spent this month + this amount vs the set limit
  const budgetForCategory = categoryBudgets.find((b) => b.category === selectedCategory);
  const monthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const spentThisMonth = transactions
    .filter((tx) => tx.type === 'expense' && tx.category === selectedCategory && tx.date.startsWith(monthKey))
    .reduce((sum, tx) => sum + tx.amount, 0);

  const newAmountPaise = isNaN(parseFloat(amount)) ? 0 : Math.round(parseFloat(amount) * 100);
  const limitWarning = budgetForCategory
    ? spentThisMonth + newAmountPaise > budgetForCategory.amountPaise
    : false;

  const renderCategoryChip = (cat: (typeof categoriesList)[number]) => {
    const isSelected = selectedCategory === cat.name;
    return (
      <PressScale
        key={cat.name}
        onPress={() => handleCategorySelect(cat.name)}
        scale={0.95}
        style={[
          styles.categoryChip,
          isSelected && { backgroundColor: alpha(cat.color, 0.12), borderColor: alpha(cat.color, 0.45) },
        ]}
        accessibilityLabel={`Category ${cat.name}`}
      >
        <CategoryIcon category={cat.name} size={15} color={cat.color} />
        <Text numberOfLines={1} style={[styles.categoryText, isSelected && { color: cat.color, fontWeight: '600' }]}>
          {cat.name}
        </Text>
      </PressScale>
    );
  };

  return (
    <Screen scroll={false} bottomInset={0}>
      <KeyboardAvoidingView style={styles.keyboardView} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TopBar
          title="Add transaction"
          variant="center"
          onBack={() => navigation.goBack()}
          right={<View style={styles.topBarSpacer} />}
        />

        <ScrollView
          ref={kbScrollRef}
          onScroll={kbOnScroll}
          scrollEventThrottle={16}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Expense / income segmented control */}
          <Rise index={0}>
            <View style={styles.segmented}>
              {(['expense', 'income'] as const).map((t) => {
                const active = transactionType === t;
                const isExp = t === 'expense';
                return (
                  <PressScale
                    key={t}
                    onPress={() => handleTypeChange(t)}
                    scale={0.97}
                    wrapStyle={{ flex: 1 }}
                    style={[styles.segment, active && { backgroundColor: isExp ? mc.redDim : mc.mintDim }]}
                    accessibilityLabel={isExp ? 'Expense' : 'Income'}
                  >
                    <View style={styles.segmentInner}>
                      <Ionicons
                        name={isExp ? 'arrow-up' : 'arrow-down'}
                        size={15}
                        color={active ? (isExp ? mc.redSoft : mc.mint) : mc.textDim}
                      />
                      <Text style={[styles.segmentText, active && { color: isExp ? mc.redSoft : mc.mint, fontWeight: '500' }]}>
                        {isExp ? 'Expense' : 'Income'}
                      </Text>
                    </View>
                  </PressScale>
                );
              })}
            </View>
          </Rise>

          {/* Scan a receipt photo — fills the form for review/edit */}
          <PressScale
            onPress={handleScanPress}
            disabled={scanning}
            scale={0.98}
            style={[styles.scanButton, scanning && styles.scanButtonBusy]}
            accessibilityLabel="Scan a receipt photo"
          >
            {scanning ? (
              <ActivityIndicator size="small" color={mc.redSoft} />
            ) : (
              <Ionicons name="scan-outline" size={18} color={mc.redSoft} />
            )}
            <Text style={styles.scanButtonText}>
              {scanning ? 'Reading receipt…' : 'Scan receipt photo'}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={mc.textGhost} />
          </PressScale>

          {scannedInfo && (
            <View style={styles.scanBanner}>
              {scannedInfo.uri ? (
                <Image source={{ uri: scannedInfo.uri }} style={styles.scanThumb} />
              ) : (
                <View style={[styles.scanThumb, styles.scanThumbFallback]}>
                  <Ionicons name="receipt-outline" size={18} color={mc.mint} />
                </View>
              )}
              <View style={styles.scanBannerText}>
                <Text style={styles.scanBannerTitle}>Filled from your receipt photo</Text>
                <Text style={styles.scanBannerSub}>
                  AI-read — check the amount and details, edit anything, then slide to save.
                </Text>
              </View>
              <PressScale
                onPress={() => setScannedInfo(null)}
                scale={0.9}
                accessibilityLabel="Dismiss scan notice"
              >
                <Ionicons name="close" size={16} color={mc.textDim} />
              </PressScale>
            </View>
          )}

          {/* Amount — 48sp, ₹ prefix, blinking caret */}
          <Rise index={1}>
            <View style={styles.amountBlock}>
              <View style={styles.amountRow}>
                <Text style={[styles.rupee, { color: isExpense ? mc.text : mc.mint }]}>₹</Text>
                <TextInput
                  ref={amountRef}
                  style={styles.amountInput}
                  placeholder="0.00"
                  placeholderTextColor={mc.textGhost}
                  keyboardType="decimal-pad"
                  value={amount}
                  onChangeText={(t) => setAmount(sanitizeMoneyInput(t))}
                  maxLength={12}
                  returnKeyType="next"
                  onSubmitEditing={() => nameRef.current?.focus()}
                  onFocus={kbOnFocus}
                  autoFocus={false}
                  accessibilityLabel="Amount"
                />
                <Animated.View style={[styles.caret, { opacity: caretBlink, backgroundColor: accent }]} pointerEvents="none" />
              </View>
              <View style={styles.quickRow}>
                {QUICK_ADD[transactionType].map((v) => (
                  <PressScale
                    key={v}
                    onPress={() => handleQuickAdd(v)}
                    scale={0.95}
                    style={styles.quickChip}
                    accessibilityLabel={`Add ${v} rupees`}
                  >
                    <Text style={styles.quickChipText}>+₹{v.toLocaleString('en-IN')}</Text>
                  </PressScale>
                ))}
              </View>
            </View>
          </Rise>

          {/* Name */}
          <Rise index={2}>
            <View style={styles.formSection}>
              <Label style={styles.fieldLabel}>{isExpense ? 'EXPENSE NAME' : 'INCOME NAME'}</Label>
              <TextInput
                ref={nameRef}
                style={styles.textInput}
                placeholder={isExpense ? 'e.g. Swiggy, Rent, Petrol' : 'e.g. Salary, Cashback, Refund'}
                placeholderTextColor={mc.textGhost}
                value={expenseName}
                onChangeText={handleNameChange}
                returnKeyType="next"
                onSubmitEditing={() => notesRef.current?.focus()}
                onFocus={kbOnFocus}
                accessibilityLabel={isExpense ? 'Expense name' : 'Income name'}
              />
              {isExpense && recentNames.length > 0 && (
                <View style={styles.recentRow}>
                  {recentNames.map((name) => (
                    <PressScale
                      key={name}
                      onPress={() => handleNameChange(name)}
                      scale={0.95}
                      style={styles.recentChip}
                    >
                      <Ionicons name="time-outline" size={12} color={mc.textDim} />
                      <Text style={styles.recentChipText}>{name}</Text>
                    </PressScale>
                  ))}
                </View>
              )}
              {nameSuggestion && (
                <View style={styles.suggestCard}>
                  <Text style={styles.suggestTitle}>
                    Last time{nameSuggestion.count > 1 ? ` · ${nameSuggestion.count} entries` : ''}
                  </Text>
                  <View style={styles.suggestRow}>
                    <PressScale
                      scale={0.95}
                      style={styles.suggestChip}
                      onPress={() => setAmount(String(nameSuggestion.amountPaise / 100))}
                      accessibilityLabel={`Use last amount ${nameSuggestion.amountPaise / 100} rupees`}
                    >
                      <Text style={styles.suggestChipText}>
                        ₹{(nameSuggestion.amountPaise / 100).toLocaleString('en-IN')}
                      </Text>
                    </PressScale>
                    <PressScale
                      scale={0.95}
                      style={styles.suggestChip}
                      onPress={() => {
                        setSelectedCategory(nameSuggestion.category);
                        setIsManualCategory(true);
                      }}
                      accessibilityLabel={`Use last category ${nameSuggestion.category}`}
                    >
                      <CategoryIcon
                        category={nameSuggestion.category}
                        size={12}
                        color={getCategoryColor(nameSuggestion.category, transactionType === 'income')}
                      />
                      <Text style={styles.suggestChipText}>{nameSuggestion.category}</Text>
                    </PressScale>
                    {nameSuggestion.note !== '' && (
                      <PressScale
                        scale={0.95}
                        style={styles.suggestChip}
                        onPress={() => setNotes(nameSuggestion.note)}
                        accessibilityLabel="Use last note"
                      >
                        <Ionicons name="document-text-outline" size={12} color={mc.textDim} />
                        <Text style={styles.suggestChipText} numberOfLines={1}>
                          {nameSuggestion.note}
                        </Text>
                      </PressScale>
                    )}
                  </View>
                </View>
              )}
            </View>
          </Rise>

          {/* Date & time */}
          <Rise index={3}>
            <View style={styles.formSection}>
              <Label style={styles.fieldLabel}>DATE AND TIME</Label>
              <View style={styles.dateTimeRow}>
                <PressScale
                  style={[styles.dateTrigger, { flex: 1.35 }]}
                  wrapStyle={{ flex: 1.35 }}
                  onPress={() => setShowDateTimePicker(true)}
                  scale={0.98}
                  accessibilityLabel="Choose date and time"
                >
                  <Ionicons name="calendar-outline" size={17} color={iconAccent} />
                  <Text style={styles.dateTriggerText}>
                    {selectedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                </PressScale>
                <PressScale
                  style={[styles.dateTrigger, { flex: 1 }]}
                  wrapStyle={{ flex: 1 }}
                  onPress={() => setShowDateTimePicker(true)}
                  scale={0.98}
                  accessibilityLabel="Choose date and time"
                >
                  <Ionicons name="time-outline" size={17} color={iconAccent} />
                  <Text style={styles.dateTriggerText}>
                    {selectedDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                  </Text>
                </PressScale>
              </View>
            </View>
          </Rise>

          {/* Payment mode (expense) / received in (income) */}
          <Rise index={4}>
            <View style={styles.formSection}>
              {isExpense ? (
                <>
                  <Label style={styles.fieldLabel}>PAYMENT MODE</Label>
                  <View style={styles.segmented}>
                    {(['upi', 'card', 'wallet'] as const).map((m) => {
                      const active = paymentMode === m;
                      return (
                        <PressScale
                          key={m}
                          onPress={() => setPaymentMode(m)}
                          scale={0.97}
                          wrapStyle={{ flex: 1 }}
                          style={[styles.segment, active && styles.segmentActive]}
                          accessibilityLabel={
                            m === 'upi' ? 'Pay with UPI' : m === 'card' ? 'Pay with card' : 'Pay with wallet'
                          }
                        >
                          <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {m === 'upi' ? 'UPI' : m === 'card' ? 'Card' : 'Wallet'}
                          </Text>
                        </PressScale>
                      );
                    })}
                  </View>

                  {paymentMode === 'upi' && accounts.length > 0 && (
                    <PressScale style={styles.accountRow} scale={0.99} onPress={() => setShowPaymentDropdown((v) => !v)} accessibilityLabel="Choose account">
                      <IconTile icon="wallet-outline" color={mc.violet} background={mc.violetDim} size={38} />
                      <View style={styles.accountMain}>
                        <Text style={styles.accountName} numberOfLines={1}>
                          {selectedPaymentAccount
                            ? (accounts.find(a => a.id === selectedPaymentAccount)?.title || 'Select account')
                            : 'UPI (no account selected)'}
                        </Text>
                        {selectedPaymentAccount ? (
                          <Text style={styles.accountSub}>
                            Balance ₹{((accounts.find(a => a.id === selectedPaymentAccount)?.amount ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons name={showPaymentDropdown ? 'chevron-up' : 'chevron-down'} size={17} color={mc.textDim} />
                    </PressScale>
                  )}

                  {paymentMode === 'card' && (
                    <PressScale style={styles.accountRow} scale={0.99} onPress={() => setShowPaymentDropdown((v) => !v)} accessibilityLabel="Choose card">
                      <IconTile icon="card-outline" color={mc.redSoft} background={mc.redDim} size={38} />
                      <View style={styles.accountMain}>
                        <Text style={styles.accountName} numberOfLines={1}>
                          {selectedCard?.name ?? 'Select card'}
                        </Text>
                        {selectedCard ? (
                          <Text style={styles.accountSub}>
                            •••• {selectedCard.endingWith}
                            {daysUntilDue !== null ? ` · due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'}` : ''}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons name={showPaymentDropdown ? 'chevron-up' : 'chevron-down'} size={17} color={mc.textDim} />
                    </PressScale>
                  )}

                  {paymentMode === 'wallet' && (
                    <PressScale style={styles.accountRow} scale={0.99} onPress={() => setShowPaymentDropdown((v) => !v)} accessibilityLabel="Choose wallet">
                      <IconTile icon="wallet-outline" color={mc.mint} background={mc.mintDim} size={38} />
                      <View style={styles.accountMain}>
                        <Text style={styles.accountName} numberOfLines={1}>
                          {selectedWallet?.name ?? 'Select wallet'}
                        </Text>
                        {selectedWallet ? (
                          <Text style={styles.accountSub}>
                            Balance ₹{(selectedWallet.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons name={showPaymentDropdown ? 'chevron-up' : 'chevron-down'} size={17} color={mc.textDim} />
                    </PressScale>
                  )}
                </>
              ) : (
                <>
                  <Label style={styles.fieldLabel}>RECEIVED IN</Label>
                  {accounts.length > 0 ? (
                    <PressScale
                      style={styles.accountRow}
                      scale={0.99}
                      onPress={() => {
                        setPaymentMode('upi');
                        setShowPaymentDropdown((v) => !v);
                      }}
                      accessibilityLabel="Choose account"
                    >
                      <IconTile icon="business-outline" color={mc.sky} background={mc.skyDim} size={38} />
                      <View style={styles.accountMain}>
                        <Text style={styles.accountName} numberOfLines={1}>
                          {primaryAccount?.title ?? 'Select account'}
                        </Text>
                        {primaryAccount ? (
                          <Text style={styles.accountSub}>
                            Balance ₹{(primaryAccount.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons name={showPaymentDropdown ? 'chevron-up' : 'chevron-down'} size={17} color={mc.textDim} />
                    </PressScale>
                  ) : null}
                </>
              )}

              {/* Dropdown — same list for UPI / card / income */}
              {showPaymentDropdown && isExpense && paymentMode === 'upi' && (
                <View style={styles.dropdown}>
                  {accounts.map((acc) => {
                    const active = selectedPaymentAccount === acc.id;
                    return (
                      <PressScale
                        key={acc.id}
                        style={[styles.dropdownRow, active && styles.dropdownRowActive]}
                        onPress={() => { setSelectedPaymentAccount(acc.id); setShowPaymentDropdown(false); }}
                        scale={0.99}
                      >
                        <Text style={[styles.dropdownText, active && { color: mc.redSoft }]}>{acc.title}</Text>
                        <Text style={styles.dropdownMeta}>
                          ₹{(acc.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </Text>
                      </PressScale>
                    );
                  })}
                </View>
              )}
              {showPaymentDropdown && isExpense && paymentMode === 'card' && (
                <View style={styles.dropdown}>
                  {cards.map((c) => {
                    const active = effectiveCardId === c.id;
                    return (
                      <PressScale
                        key={c.id}
                        style={[styles.dropdownRow, active && styles.dropdownRowActive]}
                        onPress={() => { setSelectedPaymentAccount(c.id); setShowPaymentDropdown(false); }}
                        scale={0.99}
                      >
                        <Text style={[styles.dropdownText, active && { color: mc.redSoft }]}>
                          {c.name} (•• {c.endingWith})
                        </Text>
                      </PressScale>
                    );
                  })}
                </View>
              )}
              {showPaymentDropdown && isExpense && paymentMode === 'wallet' && (
                <View style={styles.dropdown}>
                  {wallets.map((w) => {
                    const active = selectedWalletId === w.id;
                    return (
                      <PressScale
                        key={w.id}
                        style={[styles.dropdownRow, active && styles.dropdownRowActive]}
                        onPress={() => { setSelectedWalletId(w.id); setShowPaymentDropdown(false); }}
                        scale={0.99}
                      >
                        <Text style={[styles.dropdownText, active && { color: mc.redSoft }]}>{w.name}</Text>
                        <Text style={styles.dropdownMeta}>
                          ₹{(w.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </Text>
                      </PressScale>
                    );
                  })}
                </View>
              )}
              {showPaymentDropdown && !isExpense && (
                <View style={styles.dropdown}>
                  {accounts.map((acc) => {
                    const active = selectedPaymentAccount === acc.id;
                    return (
                      <PressScale
                        key={acc.id}
                        style={[styles.dropdownRow, active && styles.dropdownRowActive]}
                        onPress={() => { setSelectedPaymentAccount(acc.id); setShowPaymentDropdown(false); }}
                        scale={0.99}
                      >
                        <Text style={[styles.dropdownText, active && { color: mc.mint }]}>{acc.title}</Text>
                        <Text style={styles.dropdownMeta}>
                          ₹{(acc.amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </Text>
                      </PressScale>
                    );
                  })}
                </View>
              )}
              {isExpense && (
                <View style={styles.deductRow}>
                  <View style={styles.deductMain}>
                    <Text style={styles.deductTitle}>Deduct from balance</Text>
                    <Text style={styles.deductSub}>
                      {paymentMode === 'card'
                        ? 'Adds this amount to the card outstanding'
                        : 'Subtracts this amount from the selected balance'}
                    </Text>
                  </View>
                  <Toggle
                    value={deductFromBalance}
                    onChange={setDeductFromBalance}
                    accessibilityLabel="Deduct from balance"
                  />
                </View>
              )}
            </View>
          </Rise>

          {/* Category chips */}
          <Rise index={5}>
            <View style={styles.formSection}>
              <View style={styles.categoryHeader}>
                <Label style={styles.fieldLabel}>CATEGORY</Label>
                {!isManualCategory && expenseName.trim() !== '' && (
                  <View style={styles.autoDetectBadge}>
                    <Ionicons name="flash" size={10} color={selectedCatObj.color} />
                    <Text style={[styles.detectedLabel, { color: selectedCatObj.color }]}>Auto-detected</Text>
                  </View>
                )}
              </View>

              {!categoriesExpanded && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.categoryRow}
                  keyboardShouldPersistTaps="handled"
                >
                  {shownCategories.map(renderCategoryChip)}
                  {categoriesList.length > VISIBLE_CATEGORIES && (
                    <PressScale
                      style={styles.categoryExpandChip}
                      onPress={() => setCategoriesExpanded(true)}
                      scale={0.95}
                    >
                      <Ionicons name="chevron-down" size={13} color={mc.textDim} />
                      <Text style={styles.categoryExpandText}>View all ({categoriesList.length})</Text>
                    </PressScale>
                  )}
                </ScrollView>
              )}

              {categoriesExpanded && (
                <View style={styles.categoryGrid}>
                  {categoriesList.map(renderCategoryChip)}
                  <PressScale
                    style={styles.categoryExpandChip}
                    onPress={() => setCategoriesExpanded(false)}
                    scale={0.95}
                  >
                    <Ionicons name="chevron-up" size={13} color={mc.textDim} />
                    <Text style={styles.categoryExpandText}>Show less</Text>
                  </PressScale>
                </View>
              )}

              {limitWarning && budgetForCategory && (
                <View style={styles.limitWarning}>
                  <Ionicons name="warning" size={14} color={mc.redSoft} />
                  <Text style={styles.limitWarningText}>
                    This exceeds your {selectedCategory} limit of ₹
                    {(budgetForCategory.amountPaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })} —
                    {((spentThisMonth + newAmountPaise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })} spent
                    this month vs the limit.
                  </Text>
                </View>
              )}
            </View>
          </Rise>

          {/* Notes */}
          <Rise index={6}>
            <View style={styles.formSection}>
              <Label style={styles.fieldLabel}>NOTES</Label>
              <TextInput
                ref={notesRef}
                style={styles.textInput}
                placeholder="Add an optional note"
                placeholderTextColor={mc.textGhost}
                value={notes}
                onChangeText={setNotes}
                onFocus={kbOnFocus}
                returnKeyType="done"
              />
            </View>
          </Rise>
        </ScrollView>

        {/* Slide to add + cancel */}
        <Rise index={7} style={styles.floatingBar}>
          <SlideToUnlock
            onComplete={handleSubmit}
            label={isExpense ? 'Slide to add' : 'Slide to add income'}
            completeLabel="Adding…"
            fillColor={accent}
            knobIconColor={isExpense ? mc.white : mc.ink}
          />
          <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()} accessibilityLabel="Cancel">
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
        </Rise>
      </KeyboardAvoidingView>

      <DateTimePicker
        visible={showDateTimePicker}
        selected={selectedDate}
        onSelect={(d) => { setSelectedDate(d); setShowDateTimePicker(false); }}
        onClose={() => setShowDateTimePicker(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardView: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 2,
    paddingBottom: 24,
    gap: 14,
  },
  topBarSpacer: {
    width: 38,
  },

  // Segmented control
  segmented: {
    flexDirection: 'row',
    backgroundColor: mc.card,
    borderRadius: 20,
    padding: 4,
    gap: 2,
  },
  segment: {
    paddingVertical: 9,
    borderRadius: 16,
    alignItems: 'center',
  },
  segmentInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  segmentActive: {
    backgroundColor: mc.redDim,
  },
  segmentText: {
    fontSize: 14,
    color: mc.textDim,
  },
  segmentTextActive: {
    color: mc.redSoft,
    fontWeight: '500',
  },

  // Amount
  amountBlock: {
    alignItems: 'stretch',
    marginTop: 2,
    gap: 12,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
  },
  rupee: {
    fontSize: 44,
    fontWeight: '500',
    marginRight: 8,
  },
  amountInput: {
    width: 222,
    fontSize: 48,
    fontWeight: '500',
    color: mc.text,
    padding: 0,
  },
  caret: {
    width: 2,
    height: 40,
    borderRadius: 1,
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  quickChip: {
    backgroundColor: mc.card,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: mc.mint,
  },

  // Fields
  formSection: {
    gap: 8,
  },
  fieldLabel: {
    paddingHorizontal: 4,
  },
  textInput: {
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: mc.text,
  },

  // Recent names (expense)
  recentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: mc.card,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  recentChipText: {
    fontSize: 13,
    color: mc.text,
  },

  // Last-time suggestion (price / category / note)
  suggestCard: {
    gap: 8,
  },
  suggestTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: mc.textDim,
    textTransform: 'uppercase',
  },
  suggestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  suggestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: mc.card,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  suggestChipText: {
    fontSize: 13,
    color: mc.text,
    maxWidth: 180,
  },

  // Deduct-from-balance toggle
  deductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  deductMain: { flex: 1, minWidth: 0 },
  deductTitle: { fontSize: 14, fontWeight: '500', color: mc.text },
  deductSub: { fontSize: 11.5, color: mc.textDim, marginTop: 2, lineHeight: 16 },

  // Date & time
  dateTimeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  dateTriggerText: {
    fontSize: 15,
    color: mc.text,
  },

  // Payment mode / received in
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: mc.card,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
  },
  accountMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    color: mc.text,
  },
  accountSub: {
    fontSize: 12,
    color: mc.textDim,
  },
  dropdown: {
    backgroundColor: mc.raised,
    borderRadius: 18,
    marginTop: 6,
    paddingVertical: 4,
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  dropdownRowActive: {
    backgroundColor: alpha(mc.red, 0.08),
  },
  dropdownText: {
    fontSize: 15,
    color: mc.text,
    flexShrink: 1,
  },
  dropdownMeta: {
    fontSize: 13,
    color: mc.textDim,
  },

  // Category
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 4,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: mc.card,
    borderColor: 'transparent',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  categoryText: {
    fontSize: 13,
    color: (IS_LIGHT ? '#8B8B88' : '#C8C8CE'),
  },
  categoryExpandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: mc.card,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  categoryExpandText: {
    fontSize: 13,
    color: mc.textDim,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  autoDetectBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detectedLabel: {
    fontSize: 11,
    fontWeight: '600',
  },

  // Limit warning
  limitWarning: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: mc.redDim,
    borderRadius: 14,
    padding: 12,
  },
  limitWarningText: {
    flex: 1,
    fontSize: 12,
    color: mc.redSoft,
    lineHeight: 18,
  },

  // Floating bar (slide track + cancel)
  floatingBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
    backgroundColor: mc.canvas,
    gap: 8,
  },
  cancelButton: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  cancelButtonText: {
    fontSize: 14,
    color: mc.textDim,
  },

  // Receipt scan
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mc.line,
    borderRadius: 14,
    backgroundColor: mc.raised,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
  },
  scanButtonBusy: {
    opacity: 0.75,
  },
  scanButtonText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: mc.text,
  },
  scanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mc.line,
    borderRadius: 14,
    backgroundColor: mc.raised,
    padding: 10,
  },
  scanThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  scanThumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.canvas,
  },
  scanBannerText: {
    flex: 1,
  },
  scanBannerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: mc.text,
  },
  scanBannerSub: {
    fontSize: 11.5,
    lineHeight: 16,
    color: mc.textDim,
    marginTop: 2,
  },
});
