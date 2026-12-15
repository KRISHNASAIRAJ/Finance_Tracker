/**
 * AssistantScreen — AI voice + text assistant.
 *
 * Flow: say/type a request → edge function parses it into a registry
 * action → missing required details are asked one-by-one (chips, date/time
 * presets, pickers) → an editable preview card → Confirm executes through
 * the existing stores → Done card with View + Undo.
 *
 * Voice uses on-device speech recognition (expo-speech-recognition);
 * audio never leaves the phone. Text input always works as fallback.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

import { alpha, mc, mr } from '../../../shared/theme/meridian';
import { PressScale } from '../../../shared/components/meridian';
import { KeyboardRisingComposer } from '../../../shared/components/KeyboardRisingComposer';
import CalendarPicker from '../../../shared/components/CalendarPicker';
import TimePicker from '../../../shared/components/TimePicker';
import { useAuth } from '../../../services/AuthProvider';
import { useVoiceInput } from '../../../hooks/useVoiceInput';
import { parseUtterance, humanizeFields, validateFields } from '../../../services/assistant/parseAssistant';
import { executeIntent, getActionDef } from '../../../services/assistant/intentRegistry';
import type { FieldDef, ViewTarget } from '../../../services/assistant/assistantTypes';
import { navigateToMoreScreen, navigateToTabScreen } from '../../../navigation/deepNavigate';
import { toLocalISODate } from '../../personal/routineUtils';
import { IS_LIGHT } from '../../../shared/theme/themeMode';

interface ChatMsg {
  id: number;
  role: 'user' | 'bot';
  text: string;
}

type Phase = 'idle' | 'thinking' | 'clarify' | 'preview' | 'done';

const SUGGESTIONS: Array<{ text: string; icon: keyof typeof Ionicons.glyphMap; color: string }> = [
  { text: 'Add task: wash clothes tomorrow at 6 pm', icon: 'checkbox-outline', color: mc.sky },
  { text: 'Log expense ₹500 for grocery', icon: 'wallet-outline', color: mc.amber },
  { text: 'Add fuel fill of ₹1,000', icon: 'car-outline', color: mc.violet },
  { text: 'How much did I spend this month?', icon: 'pie-chart-outline', color: mc.mint },
  { text: 'Remind me to buy shampoo next week', icon: 'notifications-outline', color: mc.redSoft },
];

/** Preview-card icon per intent (tinted tile in the CHECK AND CONFIRM header). */
function intentIcon(intentId: string | null): { name: keyof typeof Ionicons.glyphMap; color: string } {
  const id = intentId || '';
  if (id.startsWith('task.')) return { name: 'checkbox-outline', color: mc.sky };
  if (id === 'finance.addExpense') return { name: 'wallet-outline', color: mc.amber };
  if (id === 'finance.addIncome') return { name: 'cash-outline', color: mc.mint };
  if (id === 'finance.addLent') return { name: 'people-outline', color: mc.sky };
  if (id === 'finance.markFixedPaid') return { name: 'receipt-outline', color: mc.violet };
  if (id === 'finance.querySpend') return { name: 'pie-chart-outline', color: mc.mint };
  if (id.startsWith('garage.')) return { name: 'car-outline', color: mc.violet };
  if (id === 'meal.logWeight') return { name: 'scale-outline', color: mc.amber };
  if (id.startsWith('meal.')) return { name: 'restaurant-outline', color: mc.redSoft };
  if (id.startsWith('habit.')) return { name: 'flame-outline', color: mc.amber };
  if (id === 'personal.addBuy' || id === 'personal.addGrocery') return { name: 'cart-outline', color: mc.sky };
  if (id === 'personal.addEssential') return { name: 'sparkles-outline', color: mc.violet };
  if (id === 'personal.addNote') return { name: 'document-text-outline', color: mc.amber };
  if (id === 'personal.addGoal') return { name: 'flag-outline', color: mc.redSoft };
  if (id.startsWith('people.')) return { name: 'people-outline', color: mc.mint };
  if (id.startsWith('career.')) return { name: 'briefcase-outline', color: mc.sky };
  if (id.startsWith('medication.')) return { name: 'medical-outline', color: mc.redSoft };
  return { name: 'sparkles-outline', color: mc.violet };
}

/** Friendly noun subtitle for the preview header ("New task", "New expense"…). */
function sublabelFor(intentId: string | null, fallback: string): string {
  const id = intentId || '';
  if (id === 'task.add') return 'New task';
  if (id.startsWith('task.')) return 'Task';
  if (id === 'finance.addExpense') return 'New expense';
  if (id === 'finance.addIncome') return 'New income';
  if (id === 'finance.addLent') return 'New record';
  if (id === 'garage.addFuel') return 'Fuel fill';
  if (id === 'garage.addService') return 'Vehicle service';
  if (id.startsWith('meal.')) return id.includes('Weight') ? 'Weight log' : 'Meal';
  if (id.startsWith('personal.')) return 'New item';
  if (id.startsWith('people.')) return 'Person';
  if (id.startsWith('career.')) return 'Career event';
  if (id.startsWith('medication.')) return 'Medication';
  if (id.startsWith('habit.')) return 'Habit check-in';
  return fallback;
}

function fmtAmount(paise: number): string {
  return '₹' + Math.round(paise / 100).toLocaleString('en-IN');
}

/** Small leading icon for a preview field row. */
function fieldIcon(def: FieldDef): { name: keyof typeof Ionicons.glyphMap; color: string } {
  if (def.type === 'datetime' || def.type === 'date') return { name: 'calendar-outline', color: mc.sky };
  if (def.type === 'time') return { name: 'time-outline', color: mc.sky };
  if (def.type === 'money' || def.type === 'number' || def.type === 'int') return { name: 'wallet-outline', color: mc.amber };
  const n = def.name.toLowerCase();
  if (n.includes('priorit')) return { name: 'flag-outline', color: mc.sky };
  if (n.includes('repeat') || n.includes('recurr')) return { name: 'repeat-outline', color: mc.sky };
  if (n.includes('vehicle')) return { name: 'car-outline', color: mc.violet };
  if (n.includes('meal')) return { name: 'restaurant-outline', color: mc.redSoft };
  if (n.includes('weight')) return { name: 'scale-outline', color: mc.amber };
  if (n.includes('person') || n.includes('people')) return { name: 'people-outline', color: mc.mint };
  return { name: 'sparkles-outline', color: mc.violet };
}

/** Human label for a "View" destination, e.g. MonthlySpend → "monthly spend". */
function viewLabel(view: ViewTarget): string {
  const raw = view.kind === 'tab' ? (view.screen || view.target) : view.target;
  return String(raw)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
}

let msgSeq = 0;

function questionFor(def: FieldDef): string {
  const byName: Record<string, string> = {
    dueDateTime: 'When should this be?',
    dateISO: 'Which date?',
    reminderDate: 'Which date should I remind you?',
    dueDate: 'By when?',
    amountRupees: 'How much?',
    priceRupees: 'What’s the price?',
    weightKg: 'What weight (in kg)?',
    liters: 'How many liters?',
    odometer: 'What’s the odometer reading (km)?',
    vehicleName: 'Which vehicle?',
    paymentMode: 'How was it paid?',
    mealType: 'Which meal is this?',
    timesText: 'What times? (e.g. “8 AM and 8 PM”)',
    targetName: 'Which one do you mean?',
    personName: 'Who’s it with?',
    habitName: 'Which habit did you do?',
    serviceType: 'What service was done?',
    content: 'What should the note say?',
  };
  return byName[def.name] || `What ${def.label.toLowerCase()}?`;
}

function enumLabel(v: string): string {
  return v
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export default function AssistantScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const scrollRef = useRef<ScrollView>(null);
  // Immediate double-send guard. `phase` is a render value, so reading it
  // inside the useCallback below would capture the first render forever.
  const sendingRef = useRef(false);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');

  const [intentId, setIntentId] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, any>>({});
  const [missingQueue, setMissingQueue] = useState<string[]>([]);
  const [ambiguous, setAmbiguous] = useState<{
    idField: string;
    candidates: Array<{ id: string; label: string }>;
  } | null>(null);
  const [done, setDone] = useState<{ summary: string; view?: ViewTarget; undo?: () => void | Promise<void>; answer?: { amountPaise: number; budgetPaise?: number; detail?: string } } | null>(null);
  const [voiceHint, setVoiceHint] = useState('');
  /** Last image reading(s) kept for follow-ups ("add that as lunch"). */
  const memoryRef = useRef<string[]>([]);
  /** Image attached to the next send, as a data URL for the edge function. */
  const [image, setImage] = useState<{ uri: string; base64: string } | null>(null);
  /** Preview starts as static rows (design); Edit reveals the controls. */
  const [editingPreview, setEditingPreview] = useState(false);

  const [picker, setPicker] = useState<{ field: string; kind: 'date' | 'datetime-date' } | null>(null);
  const [pendingDatetime, setPendingDatetime] = useState<Date | null>(null);
  /** Field currently picking a time (second step of datetime, or a time-only field). */
  const [timeStepField, setTimeStepField] = useState<string | null>(null);

  const pushMsg = useCallback((role: ChatMsg['role'], text: string) => {
    setMessages((m) => [...m, { id: ++msgSeq, role, text }]);
  }, []);

  /** Pick an image from the gallery (no new permission: Android's picker). */
  const pickImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.5, base64: true });
      const asset = !result.canceled ? result.assets?.[0] : undefined;
      if (!asset?.base64) return;
      const mime = asset.mimeType || 'image/jpeg';
      setImage({ uri: asset.uri, base64: `data:${mime};base64,${asset.base64}` });
    } catch {
      pushMsg('bot', 'Could not open the gallery.');
    }
  }, [pushMsg]);  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages, phase, interim]);

  const voice = useVoiceInput({
    // Same recognizer setup as the working meal dictation: the Google
    // on-device engine, Indian English with Hinglish switching when the
    // offline packs exist, and formatted transcripts.
    lang: 'en-IN',
    languageSwitch: ['en-IN', 'hi-IN'],
    preferGoogleService: true,
    addsPunctuation: true,
    onFinal: (text) => {
      setInterim('');
      void send(text);
    },
    onInterim: (text) => setInterim(text),
    onError: (err) => {
      setInterim('');
      setVoiceHint(
        err === 'permission-denied'
          ? 'Microphone permission denied — you can type instead, or allow it in system settings.'
          : err === 'not-supported'
            ? 'Voice isn’t available on this device — type instead.'
            : err === 'network'
              ? 'Voice recognition needs a network connection here — type instead.'
              : err === 'no-speech'
                ? 'I didn’t catch that — tap the mic and try again.'
                : 'Voice hit a problem — type instead.',
      );
    },
  });

  const askNextMissing = useCallback(
    (queue: string[], currentIntent: string) => {
      const def = getActionDef(currentIntent);
      const next = queue[0];
      const fieldDef = def?.fields.find((f) => f.name === next);
      if (fieldDef) pushMsg('bot', questionFor(fieldDef));
      setPhase('clarify');
    },
    [pushMsg],
  );

  const send = useCallback(
    async (rawText: string, attachedImage?: { uri: string; base64: string } | null) => {
      const text = rawText.trim();
      const img = attachedImage?.base64;
      if ((!text && !img) || sendingRef.current) return;
      sendingRef.current = true;
      setDone(null);
      setAmbiguous(null);
      pushMsg('user', text || 'Image');
      setInput('');
      setImage(null);
      setPhase('thinking');
      try {
        const parsed = await parseUtterance(text, {
          image: img,
          memory: memoryRef.current,
        });
        // Keep what the assistant read (an image's nutrients, a payee) so the
        // next "add that as lunch" still refers to it.
        if (parsed.memory) {
          memoryRef.current = [...memoryRef.current, parsed.memory].slice(-3);
          pushMsg('bot', parsed.memory);
        }
        setIntentId(parsed.intentId);
        setFields({ ...parsed.fields });
        if (parsed.missing.length) {
          setMissingQueue(parsed.missing);
          askNextMissing(parsed.missing, parsed.intentId);
        } else {
          setMissingQueue([]);
          setEditingPreview(false);
          setPhase('preview');
          pushMsg('bot', `Here’s what I understood — check it and tap Confirm:`);
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Something went wrong understanding that.';
        pushMsg('bot', message);
        setPhase('idle');
      } finally {
        sendingRef.current = false;
      }
    },
    // send is referenced by the voice hook via ref-callbacks; the sending
    // guard is a ref, so this callback never needs to be recreated.
    [pushMsg, askNextMissing],
  );

  const answerMissing = (fieldName: string, value: any) => {
    const nextFields = { ...fields, [fieldName]: value };
    setFields(nextFields);
    const rest = missingQueue.slice(1);
    setMissingQueue(rest);
    if (rest.length && intentId) {
      askNextMissing(rest, intentId);
    } else {
      setEditingPreview(false);
      setPhase('preview');
      pushMsg('bot', 'Got it — here’s the preview:');
    }
  };

  const setField = (name: string, value: any) => setFields((f) => ({ ...f, [name]: value }));

  const runExecute = useCallback(
    async (currentFields: Record<string, any>) => {
      if (!intentId) return;
      setPhase('thinking');
      const result = await executeIntent(intentId, currentFields, { userId: user?.id });
      if (result.status === 'ambiguous') {
        setAmbiguous({ idField: result.idField, candidates: result.candidates });
        pushMsg('bot', 'I found more than one match — which one did you mean?');
        setPhase('preview');
        return;
      }
      if (result.status === 'error') {
        pushMsg('bot', result.message);
        setPhase('preview');
        return;
      }
      setDone({ summary: result.summary, view: result.view, undo: result.undo, answer: result.answer });
      setAmbiguous(null);
      setPhase('done');
    },
    [intentId, user?.id, pushMsg],
  );

  const confirmPreview = () => {
    if (!intentId) return;
    // Re-validate edits made in the preview before executing.
    const { fields: validated, missing } = validateFields(intentId, fields);
    if (missing.length) {
      setFields((f) => ({ ...validated, ...f }));
      setMissingQueue(missing);
      askNextMissing(missing, intentId);
      return;
    }
    setFields(validated);
    void runExecute(validated);
  };

  const pickCandidate = (id: string) => {
    if (!ambiguous) return;
    const next = { ...fields, [ambiguous.idField]: id };
    setFields(next);
    setAmbiguous(null);
    void runExecute(next);
  };

  const handleUndo = async () => {
    if (!done?.undo) return;
    try {
      await done.undo();
      pushMsg('bot', 'Undone — back to how it was.');
    } catch {
      pushMsg('bot', 'Sorry, I couldn’t undo that.');
    }
    setDone(null);
    setIntentId(null);
    setFields({});
    setPhase('idle');
  };

  const goToView = (view: ViewTarget) => {
    setDone(null);
    setIntentId(null);
    setFields({});
    setPhase('idle');
    // deepNavigate resets with an explicit parent chain, so Back from the
    // viewed screen lands on its tab root / MoreMenu (not the Home tab).
    if (view.kind === 'more') {
      navigateToMoreScreen(view.target, view.params);
    } else if (view.kind === 'finance') {
      navigateToTabScreen('FinanceTab', view.target, view.params);
    } else {
      navigateToTabScreen(view.target as any, view.screen, view.params);
    }
  };

  const resetFlow = () => {
    setIntentId(null);
    setFields({});
    setMissingQueue([]);
    setAmbiguous(null);
    setDone(null);
    setEditingPreview(false);
    setPhase('idle');
  };

  // ── Field controls ───────────────────────────────────────────────────
  const nextMissingDef = useMemo(() => {
    if (phase !== 'clarify' || !intentId) return null;
    const def = getActionDef(intentId);
    return def?.fields.find((f) => f.name === missingQueue[0]) ?? null;
  }, [phase, intentId, missingQueue]);

  const presetDateTime = (offsetDays: number, hour: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  const renderPresets = (def: FieldDef, onPick: (v: any) => void) => {
    if (def.type === 'datetime') {
      const presets: Array<[string, string]> = [
        ['Today 9 AM', presetDateTime(0, 9)],
        ['Today 6 PM', presetDateTime(0, 18)],
        ['Tomorrow 9 AM', presetDateTime(1, 9)],
        ['Tomorrow 6 PM', presetDateTime(1, 18)],
      ];
      return (
        <View style={styles.chipWrap}>
          {presets.map(([label, v]) => (
            <PressScale key={label} onPress={() => onPick(v)} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{label}</Text>
            </PressScale>
          ))}
        </View>
      );
    }
    if (def.type === 'date') {
      const monday = new Date();
      monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
      const presets: Array<[string, string]> = [
        ['Today', toLocalISODate(new Date())],
        ['Tomorrow', toLocalISODate(new Date(Date.now() + 86400000))],
        ['Next Monday', toLocalISODate(monday)],
      ];
      return (
        <View style={styles.chipWrap}>
          {presets.map(([label, v]) => (
            <PressScale key={label} onPress={() => onPick(v)} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{label}</Text>
            </PressScale>
          ))}
        </View>
      );
    }
    if (def.type === 'time') {
      return (
        <View style={styles.chipWrap}>
          {[
            ['9:00 AM', '09:00'],
            ['6:00 PM', '18:00'],
            ['8:00 PM', '20:00'],
          ].map(([label, v]) => (
            <PressScale key={label} onPress={() => onPick(v)} style={styles.presetChip}>
              <Text style={styles.presetChipText}>{label}</Text>
            </PressScale>
          ))}
        </View>
      );
    }
    return null;
  };

  const formatFieldDisplay = (def: FieldDef, value: any): string => {
    if (value === undefined || value === null || value === '') return '';
    if (def.type === 'datetime') {
      const d = new Date(value);
      return Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    }
    if (def.type === 'date') {
      const d = new Date(String(value) + 'T00:00:00');
      return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }
    if (def.type === 'time') {
      const [h, m] = String(value).split(':').map(Number);
      const d = new Date();
      d.setHours(h || 9, m || 0, 0, 0);
      return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
    if (def.type === 'enum') return value === 'days_45' ? 'Every 45 days' : enumLabel(String(value));
    return String(value);
  };

  const renderFieldControl = (def: FieldDef, value: any, onChange: (v: any) => void, withPresets: boolean) => {
    if (def.type === 'enum') {
      const options = def.options || [];
      // Long option lists (expense categories) render as wrapping chips too —
      // still tappable and unambiguous.
      return (
        <View style={styles.chipWrap}>
          {options.map((opt) => {
            const selected = String(value ?? '') === opt;
            return (
              <TouchableOpacity
                key={opt}
                onPress={() => onChange(opt)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}
              >
                <Text style={[styles.chipLabel, selected ? styles.chipLabelOn : styles.chipLabelOff]}>
                  {opt === 'days_45' ? 'Every 45 days' : enumLabel(opt)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
    }
    if (def.type === 'datetime' || def.type === 'date' || def.type === 'time') {
      return (
        <View style={{ gap: 8 }}>
          {withPresets ? renderPresets(def, onChange) : null}
          <PressScale
            onPress={() => {
              setPendingDatetime(null);
              if (def.type === 'time') {
                setTimeStepField(def.name);
              } else {
                setPicker({
                  field: def.name,
                  kind: def.type === 'date' ? 'date' : 'datetime-date',
                });
              }
            }}
            style={styles.pickerTrigger}
          >
            <Ionicons name={def.type === 'time' ? 'time-outline' : 'calendar-outline'} size={17} color={mc.redSoft} />
            <Text style={styles.pickerTriggerText} numberOfLines={1}>
              {formatFieldDisplay(def, value) || def.placeholder || 'Pick'}
            </Text>
          </PressScale>
        </View>
      );
    }
    return (
      <TextInput
        style={styles.fieldInput}
        value={value === undefined || value === null ? '' : String(value)}
        onChangeText={onChange}
        placeholder={def.placeholder || def.label}
        placeholderTextColor={mc.textGhost}
        keyboardType={def.type === 'money' || def.type === 'number' ? 'decimal-pad' : def.type === 'int' ? 'number-pad' : 'default'}
        autoCapitalize="none"
        returnKeyType="done"
      />
    );
  };

  const renderClarifyCard = () => {
    if (!nextMissingDef) return null;
    const def = nextMissingDef;
    const isTextLike = def.type === 'text' || def.type === 'money' || def.type === 'number' || def.type === 'int';
    const current = fields[def.name];
    const canSubmitText = !isTextLike || (current !== undefined && String(current).trim() !== '');
    return (
      <View style={styles.card}>
        <Text style={styles.cardLabel}>{def.label.toUpperCase()}</Text>
        {renderFieldControl(def, current, (v) => setField(def.name, v), true)}
        {isTextLike ? (
          <PressScale
            onPress={() => canSubmitText && answerMissing(def.name, current)}
            style={[styles.continueBtn, !canSubmitText && styles.btnDisabled]}
          >
            <Text style={styles.continueBtnText}>Continue</Text>
          </PressScale>
        ) : null}
      </View>
    );
  };

  const def = intentId ? getActionDef(intentId) : undefined;
  const previewRows = intentId ? humanizeFields(intentId, fields) : [];

  const renderPreviewCard = () => {
    if (!def || phase !== 'preview') return null;
    const headIcon = intentIcon(intentId);
    const firstRow = previewRows[0];
    const headTitle =
      (fields.name as string) ||
      (fields.title as string) ||
      (firstRow && String(firstRow.value).length <= 60 ? String(firstRow.value) : def.label);
    const primaryLabel = def.label && def.label.length <= 22 ? def.label : 'Confirm';
    return (
      <View style={styles.card}>
        <Text style={styles.confirmLabel}>CHECK AND CONFIRM</Text>
        <View style={styles.previewHead}>
          <View style={[styles.previewIconTile, { backgroundColor: alpha(headIcon.color, 0.16) }]}>
            <Ionicons name={headIcon.name} size={20} color={headIcon.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.previewTitle} numberOfLines={2}>
              {headTitle}
            </Text>
            <Text style={styles.previewSub}>{sublabelFor(intentId, def.label)}</Text>
          </View>
        </View>

        {def.fields.map((f) => {
          const fi = fieldIcon(f);
          const display = formatFieldDisplay(f, fields[f.name]) || '—';
          if (!editingPreview) {
            return (
              <View key={f.name} style={styles.confirmRow}>
                <Ionicons name={fi.name} size={16} color={fi.color} />
                <Text style={styles.confirmRowLabel}>{f.label}</Text>
                {f.type === 'enum' && fields[f.name] ? (
                  <View style={[styles.confirmPill, { backgroundColor: alpha(mc.sky, 0.16) }]}>
                    <Text style={[styles.confirmPillText, { color: mc.sky }]} numberOfLines={1}>
                      {display}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.confirmRowValue} numberOfLines={1}>
                    {display}
                  </Text>
                )}
              </View>
            );
          }
          return (
            <View key={f.name} style={styles.previewRow}>
              <Text style={styles.previewFieldLabel}>
                {f.label}
                {f.required ? ' *' : ''}
              </Text>
              {renderFieldControl(f, fields[f.name], (v) => setField(f.name, v), false)}
            </View>
          );
        })}

        {previewRows.length && !editingPreview ? (
          <Text style={styles.previewSummary}>
            {previewRows.map((r) => r.value).join(' · ')}
          </Text>
        ) : null}

        {ambiguous ? (
          <View style={styles.ambiguousBox}>
            <Text style={styles.ambiguousTitle}>Which one did you mean?</Text>
            {ambiguous.candidates.map((c) => (
              <PressScale key={c.id} onPress={() => pickCandidate(c.id)} style={styles.candidateBtn}>
                <Text style={styles.candidateText} numberOfLines={2}>
                  {c.label}
                </Text>
              </PressScale>
            ))}
          </View>
        ) : null}

        <View style={styles.previewActions}>
          <PressScale
            onPress={confirmPreview}
            wrapStyle={{ flex: 1 }}
            style={[styles.footerBtn, styles.footerBtnPrimary]}
          >
            <Text style={styles.footerBtnPrimaryText} numberOfLines={1}>{primaryLabel}</Text>
          </PressScale>
          {!editingPreview ? (
            <PressScale
              onPress={() => setEditingPreview(true)}
              wrapStyle={{ flex: 1 }}
              style={[styles.footerBtn, styles.footerBtnSecondary]}
            >
              <Text style={styles.footerBtnSecondaryText}>Edit</Text>
            </PressScale>
          ) : null}
          <PressScale onPress={resetFlow} style={styles.cancelBtn}>
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </PressScale>
        </View>
      </View>
    );
  };

  const renderDoneCard = () => {
    if (!done || phase !== 'done') return null;
    const isAnswer =
      intentId === 'finance.querySpend' || intentId === 'task.queryToday' || intentId === 'nav.open';
    return (
      <View style={styles.card}>
        {isAnswer ? (
          <>
            <Text style={styles.confirmLabel}>ANSWER</Text>
            {done.answer ? (
              <>
                <Text style={styles.answerAmount}>{fmtAmount(done.answer.amountPaise)}</Text>
                <Text style={styles.answerDetail}>{done.answer.detail ?? done.summary}</Text>
                {done.answer.budgetPaise ? (
                  <View style={styles.answerBarTrack}>
                    <View
                      style={[
                        styles.answerBarFill,
                        {
                          width: `${Math.min(100, Math.round((done.answer.amountPaise / done.answer.budgetPaise) * 100))}%`,
                          backgroundColor: done.answer.amountPaise > done.answer.budgetPaise ? mc.redSoft : mc.amber,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={styles.answerText}>{done.summary}</Text>
            )}
          </>
        ) : (
          <>
            <View style={styles.previewHead}>
              <View style={[styles.previewIconTile, { backgroundColor: alpha(mc.mint, 0.16) }]}>
                <Ionicons name="checkmark" size={18} color={mc.mint} />
              </View>
              <Text style={styles.previewTitle}>Done</Text>
            </View>
            <Text style={styles.doneText}>{done.summary}</Text>
          </>
        )}
        {done.view ? (
          <PressScale
            onPress={() => done.view && goToView(done.view)}
            style={styles.answerOpenRow}
            accessibilityLabel={`Open ${viewLabel(done.view)}`}
          >
            <Text style={styles.answerOpenText}>Open {viewLabel(done.view)}</Text>
            <Ionicons name="arrow-forward-outline" size={15} color={mc.violet} />
          </PressScale>
        ) : null}
        <View style={styles.doneActions}>
          {done.undo ? (
            <PressScale
              onPress={handleUndo}
              wrapStyle={{ flex: 1 }}
              style={[styles.footerBtn, styles.footerBtnSecondary]}
            >
              <Text style={styles.footerBtnSecondaryText}>Undo</Text>
            </PressScale>
          ) : null}
          <PressScale
            onPress={() => {
              setDone(null);
              setIntentId(null);
              setFields({});
              setEditingPreview(false);
              setPhase('idle');
            }}
            wrapStyle={{ flex: 1 }}
            style={[styles.footerBtn, done.undo ? styles.footerBtnSecondary : styles.footerBtnPrimary]}
          >
            <Text style={done.undo ? styles.footerBtnSecondaryText : styles.footerBtnPrimaryText}>Done</Text>
          </PressScale>
        </View>
      </View>
    );
  };

  const thinking = phase === 'thinking';

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PressScale
          onPress={() => {
            voice.stop().catch(() => {});
            navigation.goBack();
          }}
          accessibilityLabel="Close assistant"
          style={styles.circleBtn}
        >
          <Ionicons name="close" size={21} color={mc.text} />
        </PressScale>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Assistant</Text>
          <Text style={styles.headerSub}>Say or type. I’ll set it up for you.</Text>
        </View>
        <View style={[styles.aiBadge, { backgroundColor: alpha(mc.violet, 0.16) }]}>
          <Ionicons name="sparkles-outline" size={15} color={mc.violet} />
          <Text style={[styles.aiBadgeText, { color: mc.violet }]}>AI</Text>
        </View>
      </View>

      {/* This screen is a modal (dialog) window, which does not resize
          with the keyboard like normal stack screens. On Android the chat
          area shrinks via KeyboardAvoidingView (height) so the composer
          stays above the keys; on iOS KeyboardRisingComposer glides it
          with the keyboard instead. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'android' ? 'height' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 && phase === 'idle' ? (
            <View style={styles.emptyWrap}>
              {/* Mic orb — tap to talk (same action as the composer mic). */}
              <PressScale
                onPress={
                  voice.supported
                    ? voice.listening
                      ? () => void voice.stop()
                      : () => void voice.start()
                    : undefined
                }
                accessibilityLabel={voice.listening ? 'Stop listening' : 'Tap to speak'}
                style={styles.orbOuter}
              >
                <View style={styles.orbRing}>
                  <View
                    style={[
                      styles.orbCore,
                      {
                        backgroundColor: alpha(
                          voice.listening
                            ? IS_LIGHT
                              ? mc.signal
                              : mc.redSoft
                            : mc.violet,
                          voice.listening ? 0.28 : 0.2
                        ),
                        borderColor: alpha(
                          voice.listening ? (IS_LIGHT ? mc.signal : mc.redSoft) : mc.violet,
                          0.55
                        ),
                      },
                    ]}
                  >
                    <Ionicons
                      name={voice.listening ? 'stop' : 'mic-outline'}
                      size={30}
                      color={voice.listening ? (IS_LIGHT ? mc.signal : mc.redSoft) : mc.violet}
                    />
                  </View>
                </View>
              </PressScale>
              <Text style={styles.emptyTitle}>What should I do for you?</Text>
              <Text style={styles.emptySub}>Tap the mic and say it, or pick one below.</Text>
              <View style={styles.suggestCard}>
                {SUGGESTIONS.map((s, i) => (
                  <PressScale
                    key={s.text}
                    onPress={() => void send(s.text)}
                    style={[styles.suggestRow, i > 0 && styles.suggestRowDivider]}
                  >
                    <View style={[styles.suggestTile, { backgroundColor: alpha(s.color, 0.16) }]}>
                      <Ionicons name={s.icon} size={18} color={s.color} />
                    </View>
                    <Text style={styles.suggestText}>{s.text}</Text>
                    <Ionicons
                      name="arrow-up-outline"
                      size={15}
                      color={mc.textFaint}
                      style={{ transform: [{ rotate: '-45deg' }] }}
                    />
                  </PressScale>
                ))}
              </View>
            </View>
          ) : (
            messages.map((m) => (
              <View key={m.id} style={[styles.bubbleRow, m.role === 'user' ? styles.bubbleRowUser : styles.bubbleRowBot]}>
                <View style={[styles.bubble, m.role === 'user' ? styles.bubbleUser : styles.bubbleBot]}>
                  <Text style={[styles.bubbleText, m.role === 'user' ? styles.bubbleTextUser : styles.bubbleTextBot]}>
                    {m.text}
                  </Text>
                </View>
              </View>
            ))
          )}

          {interim ? (
            <View style={[styles.bubbleRow, styles.bubbleRowUser]}>
              <View style={[styles.bubble, styles.bubbleUser, styles.bubbleInterim]}>
                <Text style={[styles.bubbleText, styles.bubbleTextUser]}>{interim}…</Text>
              </View>
            </View>
          ) : null}

          {thinking ? (
            <View style={styles.thinkingRow}>
              <ActivityIndicator size="small" color={mc.violet} />
              <Text style={styles.thinkingText}>Thinking…</Text>
            </View>
          ) : null}

          {renderClarifyCard()}
          {renderPreviewCard()}
          {renderDoneCard()}

          {voiceHint && phase === 'idle' ? <Text style={styles.voiceHint}>{voiceHint}</Text> : null}
        </ScrollView>

        {image ? (
          <View style={styles.imageChip}>
            <Image source={{ uri: image.uri }} style={styles.imageThumb} />
            <Text style={styles.imageChipText}>Image attached</Text>
            <PressScale onPress={() => setImage(null)} accessibilityLabel="Remove image">
              <Ionicons name="close" size={16} color={mc.textDim} />
            </PressScale>
          </View>
        ) : null}
        <KeyboardRisingComposer style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={voice.listening ? 'Listening…' : 'Ask me to add a task, log an expense'}
            placeholderTextColor={mc.textGhost}
            multiline
            maxLength={500}
            onSubmitEditing={() => void send(input, image)}
            returnKeyType="send"
            editable={!thinking}
          />
          <PressScale
            onPress={() => void pickImage()}
            accessibilityLabel="Attach an image"
            style={styles.attachBtn}
          >
            <Ionicons name="image-outline" size={21} color={mc.text} />
          </PressScale>
          {voice.supported ? (
            <PressScale
              onPress={voice.listening ? () => void voice.stop() : () => void voice.start()}
              accessibilityLabel={voice.listening ? 'Stop listening' : 'Start voice input'}
              style={[styles.micBtn, voice.listening && styles.micBtnActive]}
            >
              <Ionicons name={voice.listening ? 'stop' : 'mic-outline'} size={21} color={voice.listening ? mc.white : mc.ink} />
            </PressScale>
          ) : null}
          <PressScale
            onPress={() => void send(input, image)}
            accessibilityLabel="Send"
            style={[styles.sendBtn, ((!input.trim() && !image) || thinking) && styles.btnDisabled]}
          >
            <Ionicons name="arrow-up" size={20} color={mc.ink} />
          </PressScale>
        </KeyboardRisingComposer>
        {voice.listening ? (
          <Text style={styles.listeningHint}>Listening… tap the mic again to stop.</Text>
        ) : null}
      </KeyboardAvoidingView>

      <CalendarPicker
        visible={picker?.kind === 'date' || picker?.kind === 'datetime-date'}
        selected={
          picker?.field && fields[picker.field]
            ? new Date(String(fields[picker.field]).includes('T') ? String(fields[picker.field]) : String(fields[picker.field]) + 'T00:00:00')
            : new Date()
        }
        onSelect={(d) => {
          if (!picker) return;
          if (picker.kind === 'date') {
            const v = toLocalISODate(d);
            setField(picker.field, v);
            setPicker(null);
            if (phase === 'clarify') answerMissing(picker.field, v);
          } else {
            // Datetime: calendar first, then the time step.
            setPendingDatetime(d);
            const field = picker.field;
            setPicker(null);
            setTimeStepField(field);
          }
        }}
        onClose={() => setPicker(null)}
      />
      <TimePicker
        visible={!!timeStepField}
        selected={pendingDatetime ?? new Date()}
        onSelect={(d) => {
          const field = timeStepField;
          setTimeStepField(null);
          if (!field) return;
          if (pendingDatetime) {
            const iso = d.toISOString();
            setField(field, iso);
            if (phase === 'clarify') answerMissing(field, iso);
          } else {
            const pad = (n: number) => String(n).padStart(2, '0');
            const v = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
            setField(field, v);
            if (phase === 'clarify') answerMissing(field, v);
          }
          setPendingDatetime(null);
        }}
        onClose={() => setTimeStepField(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: mc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 6 },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 19, fontWeight: '600', color: mc.text },
  headerSub: { fontSize: 12, color: mc.textDim, marginTop: 1 },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: mr.full,
  },
  aiBadgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  chatScroll: { paddingHorizontal: 18, paddingBottom: 20, paddingTop: 8 },
  emptyWrap: { alignItems: 'center', paddingTop: 40, gap: 8 },
  orbOuter: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  orbRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: mc.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbCore: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 23, fontWeight: '600', color: mc.text, textAlign: 'center' },
  emptySub: { fontSize: 13, color: mc.textDim, textAlign: 'center', lineHeight: 19, paddingHorizontal: 12 },
  suggestCard: {
    alignSelf: 'stretch',
    backgroundColor: mc.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    paddingVertical: 4,
    marginTop: 18,
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  suggestRowDivider: { borderTopWidth: 1, borderTopColor: mc.lineSoft },
  suggestTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  suggestText: { flex: 1, fontSize: 14, color: mc.text, lineHeight: 19 },
  bubbleRow: { flexDirection: 'row', marginBottom: 8 },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubbleRowBot: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { backgroundColor: alpha(mc.violet, 0.3), borderBottomRightRadius: 6 },
  bubbleBot: { backgroundColor: mc.card, borderBottomLeftRadius: 6 },
  bubbleInterim: { opacity: 0.65 },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  bubbleTextUser: { color: mc.text },
  bubbleTextBot: { color: mc.text },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 },
  thinkingText: { fontSize: 13, color: mc.textDim },
  card: {
    backgroundColor: mc.card,
    borderRadius: 26,
    padding: 16,
    marginTop: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: mc.lineSoft,
  },
  cardLabel: { fontSize: 11, fontWeight: '600', letterSpacing: 1.1, color: mc.textDim, marginBottom: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: mr.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: mc.violet },
  chipOff: { backgroundColor: mc.chip },
  chipLabel: { fontSize: 13, fontWeight: '500' },
  chipLabelOn: { color: mc.ink, fontWeight: '600' },
  chipLabelOff: { color: mc.textDim },
  presetChip: {
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: mr.full,
    backgroundColor: mc.raised,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: { fontSize: 13, fontWeight: '600', color: mc.text },
  fieldInput: {
    minHeight: 52,
    paddingHorizontal: 16,
    backgroundColor: mc.raised,
    borderRadius: 16,
    color: mc.text,
    fontSize: 15,
  },
  pickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
    backgroundColor: mc.raised,
    borderRadius: 16,
  },
  pickerTriggerText: { flex: 1, fontSize: 14, color: mc.text },
  continueBtn: {
    height: 48,
    borderRadius: mr.full,
    backgroundColor: mc.violet,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  continueBtnText: { color: mc.ink, fontSize: 15, fontWeight: '600' },
  btnDisabled: { opacity: 0.4 },
  previewHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  previewTitle: { fontSize: 16, fontWeight: '600', color: mc.text },
  previewSub: { fontSize: 12, color: mc.textDim, marginTop: 1 },
  previewIconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  confirmLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: mc.violet, marginBottom: 12 },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: mc.lineSoft,
  },
  confirmRowLabel: { flex: 1, fontSize: 14, color: mc.text },
  confirmRowValue: { fontSize: 14, fontWeight: '500', color: mc.textDim },
  confirmPill: { borderRadius: mr.full, paddingHorizontal: 10, paddingVertical: 4 },
  confirmPillText: { fontSize: 12, fontWeight: '600' },
  cancelBtn: { height: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontSize: 15, fontWeight: '500', color: mc.textDim },
  answerText: { fontSize: 16, lineHeight: 23, color: mc.text },
  answerAmount: { fontSize: 30, fontWeight: '600', color: mc.text, marginTop: 2 },
  answerDetail: { fontSize: 13.5, lineHeight: 19, color: mc.textDim, marginTop: 6 },
  answerBarTrack: { height: 6, borderRadius: 3, backgroundColor: mc.track, marginTop: 12, overflow: 'hidden' },
  answerBarFill: { height: '100%', borderRadius: 3 },
  answerOpenRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  answerOpenText: { fontSize: 14, fontWeight: '600', color: mc.violet },
  previewRow: { marginBottom: 12 },
  previewFieldLabel: { fontSize: 12, color: mc.textDim, marginBottom: 6 },
  previewSummary: { fontSize: 13, color: mc.textDim, lineHeight: 19, marginBottom: 6 },
  ambiguousBox: { marginTop: 6, marginBottom: 12 },
  ambiguousTitle: { fontSize: 13, fontWeight: '600', color: mc.amber, marginBottom: 8 },
  candidateBtn: {
    backgroundColor: mc.raised,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  candidateText: { fontSize: 14, color: mc.text },
  previewActions: { flexDirection: 'row', gap: 12, marginTop: 6 },
  footerBtn: { flex: 1, height: 48, borderRadius: mr.full, alignItems: 'center', justifyContent: 'center' },
  footerBtnSecondary: { backgroundColor: mc.raised, borderWidth: 1, borderColor: mc.lineSoft },
  footerBtnSecondaryText: { color: mc.text, fontSize: 15, fontWeight: '600' },
  footerBtnPrimary: { backgroundColor: mc.violet },
  footerBtnPrimaryText: { color: mc.ink, fontSize: 15, fontWeight: '600' },
  doneCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: alpha(mc.mint, 0.12),
    borderWidth: 1,
    borderColor: alpha(mc.mint, 0.5),
    borderRadius: 20,
    padding: 14,
    marginTop: 10,
  },
  doneIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: mc.mint,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  doneText: { fontSize: 15, lineHeight: 22, color: mc.text },
  doneActions: { flexDirection: 'row', gap: 8 },
  doneViewBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: mr.full,
    backgroundColor: mc.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneViewBtnText: { color: mc.ink, fontSize: 13, fontWeight: '700' },
  doneUndoBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: mr.full,
    backgroundColor: mc.raised,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneUndoText: { color: mc.text, fontSize: 13, fontWeight: '600' },
  voiceHint: { fontSize: 13, lineHeight: 19, color: mc.amber, marginTop: 10 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: mc.lineSoft,
    backgroundColor: mc.canvas,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 110,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: mc.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: mc.lineSoft,
    color: mc.text,
    fontSize: 15,
  },
  micBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: mc.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: mc.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 6,
    padding: 6,
    borderRadius: 16,
    backgroundColor: mc.card,
    borderWidth: 1,
    borderColor: mc.lineSoft,
  },
  imageThumb: { width: 40, height: 40, borderRadius: 12 },
  imageChipText: { flex: 1, fontSize: 12, fontWeight: '500', color: mc.textDim },
  micBtnActive: { backgroundColor: mc.red },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: mc.violet,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listeningHint: { fontSize: 12, color: mc.redSoft, textAlign: 'center', paddingBottom: 10, backgroundColor: mc.canvas },
});
