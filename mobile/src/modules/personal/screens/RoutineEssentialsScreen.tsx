/**
 * RoutineEssentialsScreen — catalogue of repeat-use products (perfume,
 * shampoo, sunscreen, …): name, category, brand/size, price, product link,
 * reminder date/time, repeat cycle, extra info and status.
 *
 * Layout follows the Claude design export ("Meridian: Routine Essentials"):
 * summary tiles, search + single-select filter chips, grouped cards
 * (Overdue / Due today-this week / Using / No reminder), a detail bottom
 * sheet with share preview, and a full-screen add/edit form. Colours use
 * the app's Meridian v2 tokens (mc) so it matches every other screen.
 *
 * Reminders are scheduled locally by notificationService (one 9 AM-style
 * alarm per item/date, deduped); saving, deleting or marking purchased
 * triggers a full reminder rebuild.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';

import { alpha, mc, mr } from '../../../shared/theme/meridian';
import { PressScale } from '../../../shared/components/meridian';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import TimePicker from '../../../shared/components/TimePicker';
import { useAuth } from '../../../services/AuthProvider';
import {
  cancelNotificationByDedupKey,
  dismissPresentedByDedupKey,
  scheduleAllReminders,
} from '../../../services/notificationService';
import { usePersonalStore, type RoutineEssentialItem } from '../store';
import { useKeyboardScrollIntoView } from '../../../shared/hooks/useKeyboardScrollIntoView';
import {
  REPEAT_PRESETS,
  ROUTINE_CATEGORIES,
  ROUTINE_STATUSES,
  buildRoutineShareText,
  canMarkPurchased,
  daysUntil,
  formatRoutinePrice,
  isValidWebLink,
  normalizeLink,
  paiseToPriceInput,
  parseLocalISODate,
  parsePriceToPaise,
  reminderInfo,
  repeatLabel,
  routineGroup,
  toLocalISODate,
  type RoutineCategory,
  type RoutineStatus,
} from '../routineUtils';

const FILTERS = ['All', 'Due soon', 'Low stock', 'Need to buy', ...ROUTINE_CATEGORIES] as const;
type Filter = (typeof FILTERS)[number];

const CATEGORY_TILE = [mc.sky, mc.mint, mc.amber, mc.violet] as const;
const GROUP_TITLES: Record<string, string> = {
  overdue: 'Overdue',
  week: 'Due today / this week',
  using: 'Using',
  none: 'No reminder',
};

function fmtLong(iso: string | null): string {
  const d = iso ? parseLocalISODate(iso) : null;
  return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}
function fmtTime24(hhmm: string): string {
  const [h, m] = (hhmm || '09:00').split(':').map(Number);
  const d = new Date();
  d.setHours(h || 9, m || 0, 0, 0);
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

interface Draft {
  name: string;
  category: RoutineCategory;
  brand: string;
  price: string;
  link: string;
  reminderDate: string | null;
  reminderTime: string;
  repeatDays: number;
  isCustomRepeat: boolean;
  customDays: string;
  status: RoutineStatus;
  notes: string;
}

const blankDraft = (): Draft => ({
  name: '',
  category: 'Personal Care',
  brand: '',
  price: '',
  link: '',
  reminderDate: null,
  reminderTime: '09:00',
  repeatDays: 0,
  isCustomRepeat: false,
  customDays: '30',
  status: 'Using',
  notes: '',
});

function draftFromItem(item: RoutineEssentialItem): Draft {
  const isPreset = REPEAT_PRESETS.some((p) => p.days === item.repeatDays);
  return {
    name: item.name,
    category: item.category,
    brand: item.brand ?? '',
    price: paiseToPriceInput(item.price),
    link: item.link ?? '',
    reminderDate: item.reminderDate ?? null,
    reminderTime: item.reminderTime || '09:00',
    repeatDays: item.repeatDays ?? 0,
    isCustomRepeat: item.repeatDays > 0 && !isPreset,
    customDays: String(item.repeatDays || 30),
    status: item.status,
    notes: item.notes ?? '',
  };
}

export default function RoutineEssentialsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const {
    routineEssentials: items,
    addRoutineEssential,
    updateRoutineEssential,
    deleteRoutineEssential,
    markRoutinePurchased,
  } = usePersonalStore();
  const { scrollRef: kbScrollRef, onScroll: kbOnScroll, onFocus: kbOnFocus } = useKeyboardScrollIntoView();

  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [triedSave, setTriedSave] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [timeVisible, setTimeVisible] = useState(false);

  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledParam = useRef<string | null>(null);

  // Debounce search by 150ms (design spec).
  useEffect(() => {
    const t = setTimeout(() => setAppliedQuery(query), 150);
    return () => clearTimeout(t);
  }, [query]);

  // Notification tap with an essentialId opens that item's detail sheet.
  const essentialId: string | undefined = route?.params?.essentialId;
  useEffect(() => {
    if (!essentialId || handledParam.current === essentialId) return;
    if (items.some((i) => i.id === essentialId)) {
      handledParam.current = essentialId;
      setSheetId(essentialId);
      setView('list');
    }
  }, [essentialId, items]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3000);
  };
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const rebuildReminders = () => {
    scheduleAllReminders(true).catch(() => {});
  };

  /** Clear the item's posted notification + scheduled alarm for its
   *  previous reminder date (called before delete / mark-purchased / edit). */
  const clearItemNotification = (item: RoutineEssentialItem) => {
    if (!item.reminderDate) return;
    const key = `routine_essential_${item.id}_${item.reminderDate}`;
    dismissPresentedByDedupKey(key).catch(() => {});
    cancelNotificationByDedupKey(key).catch(() => {});
  };

  const sheetItem = sheetId ? items.find((i) => i.id === sheetId) ?? null : null;

  // ── Derived list data ────────────────────────────────────────────────
  const counts = useMemo(() => {
    let dueToday = 0;
    let thisWeek = 0;
    let low = 0;
    for (const i of items) {
      const d = daysUntil(i.reminderDate);
      if (d === 0) dueToday += 1;
      if (d !== null && d >= 0 && d <= 7) thisWeek += 1;
      if (i.status === 'Low stock') low += 1;
    }
    return { dueToday, thisWeek, low, total: items.length };
  }, [items]);

  const visible = useMemo(() => {
    const q = appliedQuery.trim().toLowerCase();
    return items.filter((i) => {
      if (q && !(i.name + ' ' + (i.brand || '') + ' ' + (i.notes || '')).toLowerCase().includes(q)) return false;
      const d = daysUntil(i.reminderDate);
      switch (filter) {
        case 'All':
          return true;
        case 'Due soon':
          return d !== null && d <= 7 && i.status !== 'Finished';
        case 'Low stock':
        case 'Need to buy':
          return i.status === filter;
        default:
          return i.category === filter;
      }
    });
  }, [items, appliedQuery, filter]);

  const grouped = useMemo(() => {
    const g: Record<string, RoutineEssentialItem[]> = { overdue: [], week: [], using: [], none: [] };
    for (const i of visible) g[routineGroup(i)].push(i);
    return g;
  }, [visible]);

  // ── Actions ──────────────────────────────────────────────────────────
  const openLink = async (raw: string) => {
    const url = normalizeLink(raw);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Cannot open link', url);
    }
  };

  const shareItem = async (item: RoutineEssentialItem) => {
    try {
      await Share.share({ message: buildRoutineShareText(item), title: item.name });
    } catch (e) {
      /* user dismissed the sheet */
      __DEV__ && console.warn('[RoutineEssentialsScreen] suppressed error', e);
    }
  };

  const handlePurchased = (item: RoutineEssentialItem) => {
    clearItemNotification(item);
    const updated = markRoutinePurchased(item.id, user?.id);
    rebuildReminders();
    if (updated) {
      showToast(
        updated.reminderDate
          ? `Marked purchased. Next reminder ${fmtLong(updated.reminderDate)}`
          : 'Marked purchased'
      );
    }
  };

  const confirmDelete = (item: RoutineEssentialItem) => {
    Alert.alert(`Delete ${item.name}?`, 'This removes the item and its reminder. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          clearItemNotification(item);
          deleteRoutineEssential(item.id, user?.id);
          rebuildReminders();
          setSheetId((cur) => (cur === item.id ? null : cur));
          setMenuId(null);
          if (view === 'form') setView('list');
          showToast('Item deleted');
        },
      },
    ]);
  };

  const openAdd = () => {
    setEditingId(null);
    setDraft(blankDraft());
    setTriedSave(false);
    setView('form');
  };

  const openEdit = (item: RoutineEssentialItem) => {
    setEditingId(item.id);
    setDraft(draftFromItem(item));
    setTriedSave(false);
    setSheetId(null);
    setMenuId(null);
    setView('form');
  };

  const handleSave = () => {
    setTriedSave(true);
    const link = normalizeLink(draft.link);
    if (!draft.name.trim()) return;
    if (link && !isValidWebLink(link)) return;
    const repeatDays = draft.isCustomRepeat
      ? Math.max(1, parseInt(draft.customDays, 10) || 30)
      : draft.repeatDays;
    const fields = {
      name: draft.name.trim(),
      category: draft.category,
      brand: draft.brand.trim(),
      price: parsePriceToPaise(draft.price),
      link,
      reminderDate: draft.reminderDate,
      reminderTime: draft.reminderTime || '09:00',
      repeatDays,
      notes: draft.notes.trim(),
      status: draft.status,
    };
    if (editingId) {
      const previous = items.find((i) => i.id === editingId);
      if (previous) clearItemNotification(previous);
      updateRoutineEssential(editingId, fields, user?.id);
      showToast('Changes saved');
    } else {
      addRoutineEssential({ ...fields, lastPurchasedDate: null }, user?.id);
      showToast('Item saved');
    }
    rebuildReminders();
    setEditingId(null);
    setView('list');
  };

  const pasteLink = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text?.trim()) setDraft((d) => ({ ...d, link: text.trim() }));
    } catch (e) {
      /* clipboard unavailable */
      __DEV__ && console.warn('[RoutineEssentialsScreen] suppressed error', e);
    }
  };

  // ── Small building blocks ────────────────────────────────────────────
  const tileColor = (item: RoutineEssentialItem) => {
    const idx = Math.max(0, ROUTINE_CATEGORIES.indexOf(item.category));
    return CATEGORY_TILE[idx] ?? CATEGORY_TILE[3];
  };

  const statusPill = (item: RoutineEssentialItem) => {
    const map: Record<RoutineStatus, { color: string }> = {
      Using: { color: mc.textDim },
      'Low stock': { color: mc.amber },
      'Need to buy': { color: mc.violet },
      Finished: { color: mc.textGhost },
    };
    const c = map[item.status]?.color ?? mc.textDim;
    return (
      <View style={[styles.pill, { borderColor: alpha(c, 0.5), backgroundColor: alpha(c, 0.1) }]}>
        <Text style={[styles.pillText, { color: c }]}>{item.status}</Text>
      </View>
    );
  };

  const reminderPill = (item: RoutineEssentialItem) => {
    const info = reminderInfo(item);
    if (info.kind === 'none') return null;
    const color =
      info.kind === 'overdue' ? mc.redSoft : info.kind === 'today' ? mc.amber : info.kind === 'later' ? mc.textDim : mc.violet;
    return (
      <View style={[styles.pill, { borderColor: alpha(color, 0.5), backgroundColor: alpha(color, 0.1) }]}>
        <Ionicons name="notifications-outline" size={11} color={color} />
        <Text style={[styles.pillText, { color }]}>{info.label}</Text>
      </View>
    );
  };

  const iconBtn = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, color: string = mc.textDim) => (
    <PressScale
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={styles.iconBtn}
    >
      <Ionicons name={icon} size={20} color={color} />
    </PressScale>
  );

  const renderCard = (item: RoutineEssentialItem) => {
    const finished = item.status === 'Finished';
    const info = reminderInfo(item);
    const overdue = info.kind === 'overdue';
    const tc = tileColor(item);
    const sub = [item.brand, formatRoutinePrice(item.price)].filter(Boolean).join(' · ') || 'No details yet';
    return (
      <View key={item.id} style={[styles.card, overdue && styles.cardOverdue]}>
        <Pressable
          onPress={() => {
            setMenuId(null);
            setSheetId(item.id);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${item.name} details`}
          style={styles.cardMain}
        >
          <View style={[styles.tile, { backgroundColor: alpha(tc, 0.16) }]}>
            <Text style={[styles.tileText, { color: tc }]}>{item.name.trim().charAt(0).toUpperCase() || '?'}</Text>
          </View>
          <View style={styles.cardText}>
            <Text style={[styles.cardName, finished && styles.cardNameDone]} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {sub}
            </Text>
          </View>
          <PressScale
            onPress={() => setMenuId((cur) => (cur === item.id ? null : item.id))}
            accessibilityLabel={`More actions for ${item.name}`}
            style={styles.overflowBtn}
          >
            <Ionicons name="ellipsis-vertical" size={18} color={mc.textDim} />
          </PressScale>
        </Pressable>

        <View style={styles.pillsRow}>
          {statusPill(item)}
          {reminderPill(item)}
        </View>

        {menuId === item.id ? (
          <View style={styles.menuRow}>
            {normalizeLink(item.link) ? (
              <TouchableOpacity style={styles.menuItem} onPress={() => { setMenuId(null); openLink(item.link); }}>
                <Ionicons name="link-outline" size={16} color={mc.sky} />
                <Text style={[styles.menuItemText, { color: mc.sky }]}>Open link</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.menuItem} onPress={() => openEdit(item)}>
              <Ionicons name="create-outline" size={16} color={mc.text} />
              <Text style={styles.menuItemText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={() => confirmDelete(item)}>
              <Ionicons name="trash-outline" size={16} color={mc.redSoft} />
              <Text style={[styles.menuItemText, { color: mc.redSoft }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.cardActions}>
          {canMarkPurchased(item) ? (
            <PressScale
              onPress={() => handlePurchased(item)}
              accessibilityLabel={`Mark ${item.name} purchased`}
              style={styles.buyBtn}
            >
              <Ionicons name="checkmark" size={15} color={mc.mint} />
              <Text style={styles.buyBtnText}>Mark purchased</Text>
            </PressScale>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {normalizeLink(item.link)
            ? iconBtn('link-outline', `Open link for ${item.name}`, () => openLink(item.link), mc.sky)
            : null}
          {iconBtn('share-outline', `Share ${item.name}`, () => shareItem(item))}
          {iconBtn('create-outline', `Edit ${item.name}`, () => openEdit(item))}
        </View>
      </View>
    );
  };

  // ── Form bits ────────────────────────────────────────────────────────
  const nameError = triedSave && !draft.name.trim();
  const linkError = draft.link.trim().length > 0 && !isValidWebLink(draft.link);

  const fieldLabel = (text: React.ReactNode, first = false) => (
    <Text style={[styles.fieldLabel, first && styles.fieldLabelFirst]}>{text}</Text>
  );

  const chipRow = (
    options: ReadonlyArray<{ label: string; selected: boolean; onPress: () => void; icon?: string }>
  ) => (
    <View style={styles.chipWrap}>
      {options.map((o) => (
        <TouchableOpacity
          key={o.label}
          onPress={o.onPress}
          accessibilityRole="button"
          accessibilityState={{ selected: o.selected }}
          activeOpacity={0.75}
          style={[styles.formChip, o.selected ? styles.formChipOn : styles.formChipOff]}
        >
          {o.icon ? (
            <Ionicons name={o.icon as any} size={15} color={o.selected ? mc.violet : mc.textDim} />
          ) : null}
          <Text style={[styles.chipText, o.selected ? styles.formChipTextOn : styles.chipTextOff]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderForm = () => {
    const categoryIcon = (c: string) =>
      c === 'Personal Care'
        ? 'water-outline'
        : c === 'Home'
          ? 'home-outline'
          : c === 'Health'
            ? 'heart-outline'
            : 'ellipsis-horizontal-outline';

    const presetDate = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return toLocalISODate(d);
    };
    const presetMonth = () => {
      const d = new Date();
      d.setMonth(d.getMonth() + 1);
      return toLocalISODate(d);
    };
    const remindPresets = [
      { label: 'Tomorrow', value: presetDate(1) },
      { label: 'In 1 week', value: presetDate(7) },
      { label: 'In 1 month', value: presetMonth() },
    ];

    const statusMeta: Record<string, { icon: string; color: string }> = {
      Using: { icon: 'checkmark-circle-outline', color: mc.mint },
      'Low stock': { icon: 'battery-half-outline', color: mc.amber },
      'Need to buy': { icon: 'cart-outline', color: mc.redSoft },
      Finished: { icon: 'archive-outline', color: mc.textDim },
    };

    return (
      <View style={styles.root}>
        <View style={styles.formHeader}>
          <PressScale onPress={() => setView('list')} accessibilityLabel="Close" style={styles.circleBtn}>
            <Ionicons name="close" size={22} color={mc.text} />
          </PressScale>
          <Text style={styles.formTitle}>{editingId ? 'Edit essential' : 'Add essential'}</Text>
          <PressScale onPress={handleSave} accessibilityLabel="Save item" style={styles.headerSaveBtn}>
            <Text style={styles.headerSaveText}>Save</Text>
          </PressScale>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView ref={kbScrollRef} onScroll={kbOnScroll} scrollEventThrottle={16} contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled">
            {/* Basics */}
            <View style={styles.sectionCard}>
              {fieldLabel(
                <>
                  <Text style={{ textTransform: 'uppercase' }}>Name</Text>{' '}
                  <Text style={{ color: mc.redSoft }}>· required</Text>
                </>,
                true
              )}
              <TextInput
                style={[styles.input, styles.inputOnCard, nameError && styles.inputError, focusedField === 'name' && styles.inputFocused]}
                value={draft.name}
                onChangeText={(v) => setDraft((d) => ({ ...d, name: v }))}
                onFocus={() => { setFocusedField('name'); kbOnFocus(); }}
                onBlur={() => setFocusedField(null)}
                placeholder="e.g. Shampoo"
                placeholderTextColor={mc.textGhost}
                autoFocus={!editingId}
              />
              {nameError ? <Text style={styles.helperError}>Enter a name to save this item.</Text> : null}

              {fieldLabel('Category')}
              {chipRow(
                ROUTINE_CATEGORIES.map((c) => ({
                  label: c,
                  icon: categoryIcon(c),
                  selected: draft.category === c,
                  onPress: () => setDraft((d) => ({ ...d, category: c })),
                }))
              )}

              {fieldLabel('Brand / variant / size')}
              <TextInput
                style={[styles.input, styles.inputOnCard, focusedField === 'brand' && styles.inputFocused]}
                value={draft.brand}
                onChangeText={(v) => setDraft((d) => ({ ...d, brand: v }))}
                onFocus={() => { setFocusedField('brand'); kbOnFocus(); }}
                onBlur={() => setFocusedField(null)}
                placeholder="e.g. Clinic Plus (250 ml)"
                placeholderTextColor={mc.textGhost}
              />

              {fieldLabel('Price')}
              <View style={styles.priceWrap}>
                <Text style={styles.pricePrefix}>₹</Text>
                <TextInput
                  style={[styles.input, styles.inputOnCard, { flex: 1, paddingLeft: 30 }, focusedField === 'price' && styles.inputFocused]}
                  value={draft.price}
                  onChangeText={(v) => setDraft((d) => ({ ...d, price: v }))}
                  onFocus={() => { setFocusedField('price'); kbOnFocus(); }}
                  onBlur={() => setFocusedField(null)}
                  placeholder="0"
                  placeholderTextColor={mc.textGhost}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            {/* Product link */}
            <View style={styles.sectionCard}>
              {fieldLabel('Product link', true)}
              <View style={styles.linkRow}>
                <TextInput
                  style={[styles.input, styles.inputOnCard, { flex: 1 }, linkError && styles.inputError, focusedField === 'link' && styles.inputFocused]}
                  value={draft.link}
                  onChangeText={(v) => setDraft((d) => ({ ...d, link: v }))}
                  onFocus={() => { setFocusedField('link'); kbOnFocus(); }}
                  onBlur={() => setFocusedField(null)}
                  placeholder="https://"
                  placeholderTextColor={mc.textGhost}
                  autoCapitalize="none"
                  keyboardType="url"
                />
                <PressScale onPress={pasteLink} accessibilityLabel="Paste link" style={styles.pasteBtn}>
                  <Ionicons name="clipboard-outline" size={19} color={mc.textDim} />
                </PressScale>
              </View>
              {linkError ? (
                <Text style={styles.helperError}>That does not look like a web link. Start with https://</Text>
              ) : (
                <Text style={styles.helper}>Optional. Opens in your browser.</Text>
              )}
            </View>

            {/* Reminder + repeat */}
            <View style={styles.sectionCard}>
              {fieldLabel('Reminder', true)}
              <View style={styles.twoCol}>
                <PressScale onPress={() => setCalendarVisible(true)} style={[styles.inputTrigger, styles.triggerOnCard, { flex: 1.4 }]}>
                  <Ionicons name="calendar-outline" size={16} color={mc.redSoft} />
                  <Text style={styles.inputTriggerText} numberOfLines={1}>
                    {draft.reminderDate ? fmtLong(draft.reminderDate) : 'Remind me'}
                  </Text>
                </PressScale>
                <PressScale onPress={() => setTimeVisible(true)} style={[styles.inputTrigger, styles.triggerOnCard, { flex: 1 }]}>
                  <Ionicons name="time-outline" size={16} color={mc.redSoft} />
                  <Text style={styles.inputTriggerText} numberOfLines={1}>
                    {fmtTime24(draft.reminderTime)}
                  </Text>
                </PressScale>
              </View>

              <View style={{ marginTop: 10 }}>
                {chipRow(
                  remindPresets.map((p) => ({
                    label: p.label,
                    selected: draft.reminderDate === p.value,
                    onPress: () => setDraft((d) => ({ ...d, reminderDate: p.value })),
                  }))
                )}
              </View>

              {fieldLabel('Repeat')}
              {chipRow([
                ...REPEAT_PRESETS.map((p) => ({
                  label: p.label,
                  selected: !draft.isCustomRepeat && draft.repeatDays === p.days,
                  onPress: () => setDraft((d) => ({ ...d, isCustomRepeat: false, repeatDays: p.days })),
                })),
                {
                  label: 'Custom',
                  selected: draft.isCustomRepeat,
                  onPress: () => setDraft((d) => ({ ...d, isCustomRepeat: true })),
                },
              ])}
              {draft.isCustomRepeat ? (
                <View style={styles.customRow}>
                  <Text style={styles.customLabel}>Every</Text>
                  <TextInput
                    style={[styles.input, styles.inputOnCard, styles.customInput]}
                    value={draft.customDays}
                    onChangeText={(v) => setDraft((d) => ({ ...d, customDays: v.replace(/[^0-9]/g, '') }))}
                    onFocus={kbOnFocus}
                    keyboardType="number-pad"
                    placeholder="30"
                    placeholderTextColor={mc.textGhost}
                  />
                  <Text style={styles.customLabel}>days</Text>
                </View>
              ) : null}

              {draft.reminderDate ? (
                <TouchableOpacity style={styles.clearRow} onPress={() => setDraft((d) => ({ ...d, reminderDate: null }))}>
                  <Ionicons name="close-circle" size={15} color={mc.redSoft} />
                  <Text style={styles.clearText}>Clear reminder date</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.reminderBanner}>
                  <Ionicons name="notifications-outline" size={16} color={mc.violet} />
                  <Text style={styles.reminderBannerText}>
                    Pick a date to set a reminder. Default time is 9:00 am.
                  </Text>
                </View>
              )}
            </View>

            {/* Status */}
            <View style={styles.sectionCard}>
              {fieldLabel('Status', true)}
              <View style={styles.statusGrid}>
                {ROUTINE_STATUSES.map((s) => {
                  const meta = statusMeta[s];
                  const selected = draft.status === s;
                  return (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setDraft((d) => ({ ...d, status: s }))}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      activeOpacity={0.75}
                      style={[
                        styles.statusTile,
                        selected
                          ? { backgroundColor: alpha(meta.color, 0.14), borderColor: alpha(meta.color, 0.65) }
                          : styles.statusTileOff,
                      ]}
                    >
                      <Ionicons name={meta.icon as any} size={17} color={selected ? meta.color : mc.textDim} />
                      <Text style={[styles.statusTileText, selected ? { color: meta.color } : styles.statusTileTextOff]}>
                        {s}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Extra information */}
            <View style={styles.sectionCard}>
              {fieldLabel('Extra information', true)}
              <TextInput
                style={[styles.input, styles.inputOnCard, styles.notesInput, focusedField === 'notes' && styles.inputFocused]}
                value={draft.notes}
                onChangeText={(v) => setDraft((d) => ({ ...d, notes: v }))}
                onFocus={() => { setFocusedField('notes'); kbOnFocus(); }}
                onBlur={() => setFocusedField(null)}
                placeholder="Preferred seller, variant, where to buy"
                placeholderTextColor={mc.textGhost}
                multiline
                textAlignVertical="top"
              />
            </View>

            {editingId ? (
              <PressScale
                onPress={() => {
                  const item = items.find((i) => i.id === editingId);
                  if (item) confirmDelete(item);
                }}
                accessibilityLabel="Delete item"
                style={styles.deleteBtn}
              >
                <Ionicons name="trash-outline" size={17} color={mc.redSoft} />
                <Text style={styles.deleteBtnText}>Delete item</Text>
              </PressScale>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        <View style={styles.formFooter}>
          <PressScale onPress={handleSave} style={[styles.footerBtn, styles.footerBtnPrimary]}>
            <Text style={styles.footerBtnPrimaryText}>Save item</Text>
          </PressScale>
        </View>
      </View>
    );
  };

  // ── Detail sheet ─────────────────────────────────────────────────────
  const renderSheet = () => {
    const item = sheetItem;
    if (!item) return null;
    const tc = tileColor(item);
    const hasLink = !!normalizeLink(item.link);
    const rows: Array<[string, string]> = [
      ['Category', item.category],
      ['Brand / size', item.brand || 'Not added'],
      ['Price', formatRoutinePrice(item.price) || 'Not added'],
      [
        'Reminder',
        item.reminderDate ? `${fmtLong(item.reminderDate)}, ${fmtTime24(item.reminderTime)}` : 'No reminder',
      ],
      ['Repeat', repeatLabel(item.repeatDays)],
      ['Last purchased', item.lastPurchasedDate ? fmtLong(item.lastPurchasedDate) : 'Not yet'],
      ['Link', hasLink ? normalizeLink(item.link) : 'Not added'],
      ['Notes', item.notes?.trim() ? item.notes.trim() : 'None'],
    ];
    return (
      <Modal visible transparent animationType="slide" onRequestClose={() => setSheetId(null)}>
        <View style={styles.sheetOverlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setSheetId(null)} accessibilityLabel="Close details" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.sheetHead}>
                <View style={[styles.tile, { backgroundColor: alpha(tc, 0.16) }]}>
                  <Text style={[styles.tileText, { color: tc }]}>
                    {item.name.trim().charAt(0).toUpperCase() || '?'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <View style={styles.pillsRow}>
                    {statusPill(item)}
                    {reminderPill(item)}
                  </View>
                </View>
              </View>

              <View style={styles.dl}>
                {rows.map(([k, v]) => (
                  <View key={k} style={styles.dlRow}>
                    <Text style={styles.dlKey}>{k}</Text>
                    <Text style={[styles.dlVal, k === 'Link' && hasLink ? { color: mc.sky } : null]}>{v}</Text>
                  </View>
                ))}
              </View>

              <Text style={[styles.groupTitle, { marginTop: 18 }]}>SHARE PREVIEW</Text>
              <View style={styles.preview}>
                <Text style={styles.previewText}>{buildRoutineShareText(item)}</Text>
              </View>

              <PressScale onPress={() => shareItem(item)} style={styles.shareBtn}>
                <Ionicons name="share-outline" size={18} color={mc.ink} />
                <Text style={styles.shareBtnText}>Share item</Text>
              </PressScale>

              <View style={styles.sheetActionRow}>
                <PressScale
                  onPress={() => hasLink && openLink(item.link)}
                  style={[styles.sheetAction, !hasLink && styles.sheetActionDisabled]}
                  accessibilityLabel="Open link"
                >
                  <Text style={styles.sheetActionText}>Open link</Text>
                </PressScale>
                <PressScale onPress={() => openEdit(item)} style={styles.sheetAction} accessibilityLabel="Edit item">
                  <Text style={styles.sheetActionText}>Edit</Text>
                </PressScale>
                <PressScale onPress={() => handlePurchased(item)} style={styles.sheetAction} accessibilityLabel="Mark purchased">
                  <Text style={[styles.sheetActionText, { color: mc.mint }]}>Purchased</Text>
                </PressScale>
              </View>

              {hasLink ? null : <Text style={styles.sheetHint}>No product link saved</Text>}

              <PressScale onPress={() => confirmDelete(item)} style={styles.deleteBtn}>
                <Ionicons name="trash-outline" size={17} color={mc.redSoft} />
                <Text style={styles.deleteBtnText}>Delete item</Text>
              </PressScale>
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  // ── List ─────────────────────────────────────────────────────────────
  const renderList = () => (
    <View style={styles.root}>
      <View style={styles.listHeader}>
        <PressScale
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
          style={styles.circleBtn}
        >
          <Ionicons name="arrow-back" size={20} color={mc.text} />
        </PressScale>
        <View style={{ flex: 1 }} />
        <PressScale onPress={openAdd} accessibilityLabel="Add item" style={styles.addCircle}>
          <Ionicons name="add" size={20} color={mc.white} />
        </PressScale>
      </View>

      <ScrollView contentContainerStyle={styles.listScroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.bigTitle}>Routine Essentials</Text>

        {items.length > 0 ? (
          <>
            <View style={styles.summary}>
              {[
                [String(counts.dueToday), 'Due today'],
                [String(counts.thisWeek), 'This week'],
                [String(counts.low), 'Low stock'],
                [String(counts.total), 'Tracked'],
              ].map(([n, label], idx) => (
                <View key={label} style={[styles.summaryCell, idx > 0 && styles.summaryDivider]}>
                  <Text style={styles.summaryNum}>{n}</Text>
                  <Text style={styles.summaryLabel}>{label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={mc.textDim} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search items"
                placeholderTextColor={mc.textGhost}
                returnKeyType="search"
              />
              {query ? (
                <PressScale onPress={() => setQuery('')} accessibilityLabel="Clear search" style={styles.iconBtn}>
                  <Ionicons name="close" size={18} color={mc.textDim} />
                </PressScale>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
            >
              {FILTERS.map((f) => {
                const selected = filter === f;
                return (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFilter(f)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    activeOpacity={0.75}
                    style={[styles.chip, styles.filterChip, selected ? styles.chipOn : styles.chipOff]}
                  >
                    <Text style={[styles.chipText, selected ? styles.chipTextOn : styles.chipTextOff]}>{f}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={[styles.emptyTile, { backgroundColor: alpha(mc.violet, 0.16) }]}>
              <Text style={[styles.emptyTileText, { color: mc.violet }]}>R</Text>
            </View>
            <Text style={styles.emptyTitle}>Nothing tracked yet</Text>
            <Text style={styles.emptySub}>
              Save products you repurchase, like shampoo or sunscreen, and get a reminder before you run out.
            </Text>
            <PressScale onPress={openAdd} style={styles.emptyBtn}>
              <Ionicons name="add" size={18} color={mc.ink} />
              <Text style={styles.emptyBtnText}>Add first item</Text>
            </PressScale>
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={[styles.emptyTile, { backgroundColor: alpha(mc.textDim, 0.14) }]}>
              <Ionicons name="search" size={28} color={mc.textDim} />
            </View>
            <Text style={styles.emptyTitle}>No matches</Text>
            <Text style={styles.emptySub}>
              Nothing found{appliedQuery ? ` for “${appliedQuery}”` : ''} in {filter}. Try another word or clear
              filters.
            </Text>
            <PressScale
              onPress={() => {
                setQuery('');
                setAppliedQuery('');
                setFilter('All');
              }}
              style={styles.emptyBtnSecondary}
            >
              <Text style={styles.emptyBtnSecondaryText}>Clear search and filters</Text>
            </PressScale>
          </View>
        ) : (
          (['overdue', 'week', 'using', 'none'] as const).map((g) =>
            grouped[g].length ? (
              <View key={g}>
                <Text
                  style={[
                    styles.groupTitle,
                    g === 'overdue' && { color: mc.redSoft },
                    g === 'week' && { color: mc.amber },
                  ]}
                >
                  {GROUP_TITLES[g]} ({grouped[g].length})
                </Text>
                {grouped[g].map(renderCard)}
              </View>
            ) : null
          )
        )}
      </ScrollView>
    </View>
  );

  const timeDate = useMemo(() => {
    const [h, m] = (draft.reminderTime || '09:00').split(':').map(Number);
    const d = new Date();
    d.setHours(h || 9, m || 0, 0, 0);
    return d;
  }, [draft.reminderTime]);

  return (
    <>
      {view === 'form' ? renderForm() : renderList()}
      {renderSheet()}

      <CalendarPicker
        visible={calendarVisible}
        selected={draft.reminderDate ? (parseLocalISODate(draft.reminderDate) ?? new Date()) : new Date()}
        onSelect={(d) => {
          setDraft((cur) => ({ ...cur, reminderDate: toLocalISODate(d) }));
          setCalendarVisible(false);
        }}
        onClose={() => setCalendarVisible(false)}
      />
      <TimePicker
        visible={timeVisible}
        selected={timeDate}
        onSelect={(d) => {
          const pad = (n: number) => String(n).padStart(2, '0');
          setDraft((cur) => ({ ...cur, reminderTime: `${pad(d.getHours())}:${pad(d.getMinutes())}` }));
        }}
        onClose={() => setTimeVisible(false)}
      />

      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Ionicons name="checkmark-circle" size={17} color={mc.mint} />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: mc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  // Header / list chrome
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listScroll: { paddingHorizontal: 18, paddingBottom: 40 },
  bigTitle: { fontSize: 30, fontWeight: '600', color: mc.text, letterSpacing: -0.3, marginTop: 4, marginBottom: 16 },
  summary: {
    flexDirection: 'row',
    backgroundColor: mc.card,
    borderRadius: 28,
    paddingVertical: 16,
    marginBottom: 12,
  },
  summaryCell: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  summaryDivider: { borderLeftWidth: 1, borderLeftColor: mc.lineSoft },
  summaryNum: { fontSize: 26, fontWeight: '600', color: mc.text },
  summaryLabel: { fontSize: 11, color: mc.textDim, marginTop: 2 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 18,
    backgroundColor: mc.card,
    borderRadius: mr.full,
  },
  searchInput: { flex: 1, color: mc.text, fontSize: 15, minWidth: 0 },
  chipsScroll: { paddingVertical: 12, gap: 8, paddingRight: 4 },
  chip: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: mr.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChip: { marginRight: 8 },
  chipOn: { backgroundColor: mc.violet },
  chipOff: { backgroundColor: mc.chip },
  chipText: { fontSize: 13, fontWeight: '500' },
  chipTextOn: { color: mc.ink, fontWeight: '600' },
  chipTextOff: { color: mc.textDim },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  groupTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
    color: mc.textDim,
    marginTop: 16,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  // Cards
  card: {
    backgroundColor: mc.card,
    borderRadius: 28,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cardOverdue: { borderColor: alpha(mc.redSoft, 0.5) },
  cardMain: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tileText: { fontSize: 17, fontWeight: '700' },
  cardText: { flex: 1, minWidth: 0 },
  cardName: { fontSize: 15, fontWeight: '600', color: mc.text },
  cardNameDone: { color: mc.textGhost },
  cardSub: { fontSize: 13, color: mc.textDim, marginTop: 2 },
  overflowBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginTop: -4 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: mr.full,
    borderWidth: 1,
  },
  pillText: { fontSize: 12, fontWeight: '500' },
  menuRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    backgroundColor: mc.raised,
    borderRadius: 16,
    padding: 8,
  },
  menuItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
  },
  menuItemText: { fontSize: 13, fontWeight: '500', color: mc.text },
  cardActions: { flexDirection: 'row', alignItems: 'center', marginTop: 10, minHeight: 48 },
  buyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: mr.full,
    borderWidth: 1,
    borderColor: alpha(mc.mint, 0.45),
    marginLeft: -6,
  },
  buyBtnText: { color: mc.mint, fontSize: 13, fontWeight: '600' },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  // Empty states
  emptyWrap: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 10 },
  emptyTile: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTileText: { fontSize: 28, fontWeight: '700' },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: mc.text, textAlign: 'center' },
  emptySub: { fontSize: 14, color: mc.textDim, textAlign: 'center', lineHeight: 20 },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 20,
    borderRadius: mr.full,
    backgroundColor: mc.violet,
    marginTop: 8,
  },
  emptyBtnText: { color: mc.ink, fontSize: 15, fontWeight: '600' },
  emptyBtnSecondary: {
    height: 48,
    paddingHorizontal: 20,
    borderRadius: mr.full,
    backgroundColor: mc.raised,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  emptyBtnSecondaryText: { color: mc.text, fontSize: 14, fontWeight: '600' },
  // Form
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 12,
  },
  formTitle: { flex: 1, fontSize: 19, fontWeight: '600', color: mc.text, textAlign: 'center' },
  headerSaveBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  headerSaveText: { fontSize: 16, fontWeight: '600', color: mc.violet },
  formScroll: { paddingHorizontal: 18, paddingBottom: 24 },
  sectionCard: {
    backgroundColor: mc.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    padding: 16,
    marginTop: 14,
  },
  fieldLabel: { fontSize: 12, color: mc.textDim, marginTop: 16, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 },
  fieldLabelFirst: { marginTop: 0 },
  inputOnCard: { backgroundColor: mc.raised },
  inputFocused: { borderColor: alpha(mc.violet, 0.65) },
  triggerOnCard: { backgroundColor: mc.raised },
  formChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: mr.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  formChipOn: { backgroundColor: alpha(mc.violet, 0.16), borderColor: alpha(mc.violet, 0.65) },
  formChipOff: { backgroundColor: mc.raised, borderColor: mc.lineSoft },
  formChipTextOn: { color: mc.violet, fontWeight: '600' },
  reminderBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: alpha(mc.violet, 0.14),
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 14,
  },
  reminderBannerText: { flex: 1, fontSize: 13, lineHeight: 19, color: mc.violet },
  statusTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    width: '48%',
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  statusTileOff: { backgroundColor: mc.raised, borderColor: mc.lineSoft },
  statusTileText: { fontSize: 14, fontWeight: '600' },
  statusTileTextOff: { color: mc.textDim },
  input: {
    minHeight: 52,
    paddingHorizontal: 18,
    backgroundColor: mc.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'transparent',
    color: mc.text,
    fontSize: 15,
  },
  inputError: { borderColor: alpha(mc.redSoft, 0.7) },
  notesInput: { paddingTop: 14, minHeight: 88, textAlignVertical: 'top' },
  helper: { fontSize: 12, color: mc.textDim, marginTop: 4 },
  helperError: { fontSize: 12, color: mc.redSoft, marginTop: 4 },
  priceWrap: { position: 'relative' },
  pricePrefix: { position: 'absolute', left: 16, top: 15, fontSize: 15, color: mc.textDim, zIndex: 1 },
  linkRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  pasteBtn: {
    width: 52,
    height: 52,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: { flexDirection: 'row', gap: 12 },
  inputTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
    backgroundColor: mc.card,
    borderRadius: 20,
  },
  inputTriggerText: { flex: 1, fontSize: 14, color: mc.text },
  clearRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, minHeight: 32 },
  clearText: { fontSize: 13, color: mc.redSoft },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  customLabel: { fontSize: 14, color: mc.textDim },
  customInput: { width: 84, textAlign: 'center', paddingHorizontal: 8 },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusSeg: { minHeight: 48, paddingHorizontal: 16, borderRadius: mr.full, alignItems: 'center', justifyContent: 'center' },
  statusSegItem: { width: '48%' },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    marginTop: 20,
    borderRadius: mr.full,
  },
  deleteBtnText: { color: mc.redSoft, fontSize: 15, fontWeight: '600' },
  formFooter: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: mc.canvas,
    borderTopWidth: 1,
    borderTopColor: mc.lineSoft,
    paddingBottom: Platform.OS === 'android' ? 18 : 24,
  },
  footerBtn: { flex: 1, height: 48, borderRadius: mr.full, alignItems: 'center', justifyContent: 'center' },
  footerBtnSecondary: { backgroundColor: mc.raised, borderWidth: 1, borderColor: mc.lineSoft },
  footerBtnSecondaryText: { color: mc.text, fontSize: 15, fontWeight: '600' },
  footerBtnPrimary: { backgroundColor: mc.violet },
  footerBtnPrimaryText: { color: mc.ink, fontSize: 15, fontWeight: '600' },
  // Detail sheet
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: mc.raised,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    borderTopWidth: 1,
    borderTopColor: mc.lineSoft,
    maxHeight: '92%',
    paddingHorizontal: 18,
    paddingBottom: 20,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 9,
    backgroundColor: mc.lineSoft,
    alignSelf: 'center',
    marginVertical: 10,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  sheetName: { fontSize: 17, fontWeight: '600', color: mc.text },
  dl: { gap: 10 },
  dlRow: { flexDirection: 'row', gap: 12 },
  dlKey: { width: 110, fontSize: 13, color: mc.textDim },
  dlVal: { flex: 1, fontSize: 14, color: mc.text },
  preview: {
    backgroundColor: mc.canvas,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: mc.lineSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  previewText: { fontSize: 13, lineHeight: 19, color: mc.textDim },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: mr.full,
    backgroundColor: mc.violet,
  },
  shareBtnText: { color: mc.ink, fontSize: 15, fontWeight: '600' },
  sheetActionRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  sheetAction: {
    flex: 1,
    height: 48,
    borderRadius: mr.full,
    backgroundColor: mc.card,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionDisabled: { opacity: 0.4 },
  sheetActionText: { color: mc.text, fontSize: 14, fontWeight: '600' },
  sheetHint: { fontSize: 12, color: mc.textDim, textAlign: 'center', marginTop: 8 },
  // Toast
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: alpha(mc.mint, 0.14),
    borderWidth: 1,
    borderColor: alpha(mc.mint, 0.6),
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    zIndex: 50,
  },
  toastText: { flex: 1, color: mc.mintText, fontSize: 13, fontWeight: '500' },
});
