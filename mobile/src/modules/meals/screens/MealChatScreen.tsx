/**
 * MealChatScreen — conversational meal log management.
 * Type a request like "add a banana to lunch" or "remove the chapati" and the
 * AI proposes structured changes that you review and confirm before applying.
 */
import { STATUS_BAR_TOP_INSET } from '../../../shared/theme/statusBarInset';
import React, { useState, useRef, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useMealStore,  MealFoodItem } from '../store';
import { useAuth } from '../../../services/AuthProvider';
import { analyzeMealManage, ProposedChange } from '../../../services/aiServices';
import { tc, ts, tr } from '../../../shared/theme/tracend';
import { getTodayDateString, formatDateFull } from '../../../shared/istDate';
import { KeyboardRisingComposer } from '../../../shared/components/KeyboardRisingComposer';
import VoiceMicButton from '../../../shared/components/VoiceMicButton';
import { MEAL_CONTEXTUAL_STRINGS } from '../voiceVocab';
import { MealHeader, mealChromeStyles } from '../components/MealUI';

type RouteParams = {
  MealChat: { date?: string } | undefined;
};

type ChatMsg = { id: string; role: 'user' | 'assistant'; text: string };

const QUICK_PROMPTS = [
  'Add a banana to lunch',
  'Remove something from today',
  'Make dinner higher protein',
];

export default function MealChatScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'MealChat'>>();
  const paramDate = route.params?.date || getTodayDateString();
  const { entries, addEntry, editEntry, deleteEntry } = useMealStore();
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [dictating, setDictating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [proposed, setProposed] = useState<ProposedChange[]>([]);
  const [applying, setApplying] = useState(false);
  const listRef = useRef<FlatList<ChatMsg>>(null);

  const dayEntries = useMemo(
    () => entries.filter((e) => e.date.slice(0, 10) === paramDate),
    [entries, paramDate]
  );

  const buildTodayContext = () => {
    if (dayEntries.length === 0) return 'No meals logged for this day yet.';
    const lines: string[] = [];
    for (const entry of dayEntries) {
      lines.push(`${entry.mealType.toUpperCase()} (entryId: ${entry.id}):`);
      for (const item of entry.items) {
        lines.push(`  - ${item.name}${item.quantity ? ` (${item.quantity})` : ''}: ${item.calories}cal, ${item.protein}g P, ${item.carbs}g C, ${item.fat}g F`);
      }
    }
    return lines.join('\n');
  };

  const send = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || dictating) return;
    setInput('');
    setProposed([]);
    setMessages((m) => [...m, { id: `${Date.now()}-u`, role: 'user', text }]);
    setLoading(true);
    try {
      // Include prior turns so follow-ups like "add another item" work without
      // the user having to repeat or manually enter nutrition values.
      const conversation = messages
        .filter((m) => m.text.trim())
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.text }));
      const result = await analyzeMealManage(text, buildTodayContext(), undefined, conversation);
      setMessages((m) => [...m, { id: `${Date.now()}-a`, role: 'assistant', text: result.message || 'Here is what I propose.' }]);
      setProposed(Array.isArray(result.proposedChanges) ? result.proposedChanges : []);
    } catch (e: any) {
      setMessages((m) => [...m, { id: `${Date.now()}-a`, role: 'assistant', text: `Something went wrong: ${e?.message || 'try again'}` }]);
    }
    setLoading(false);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 150);
  };

  const applyChanges = () => {
    if (applying || proposed.length === 0) return;
    setApplying(true);
    for (const ch of proposed) {
      if (ch.type === 'delete') {
        if (ch.entryId) deleteEntry(ch.entryId, user?.id);
      } else if (ch.type === 'modify') {
        if (ch.entryId && ch.items.length > 0) {
          editEntry(ch.entryId, { items: ch.items }, user?.id);
        }
      } else if (ch.type === 'add') {
        const validItems = ch.items.filter((i) => i.name.trim());
        if (validItems.length > 0) {
          addEntry(
            {
              date: new Date(paramDate + 'T12:00:00+05:30').toISOString(),
              mealType: ch.mealType || 'lunch',
              items: validItems,
              notes: '',
            },
            user?.id
          );
        }
      }
    }
    setApplying(false);
    setProposed([]);
    setMessages((m) => [...m, { id: `${Date.now()}-a`, role: 'assistant', text: `Applied ${proposed.length} change${proposed.length > 1 ? 's' : ''}. Check your log for today.` }]);
  };

  const macroSummary = (items: MealFoodItem[]) => {
    const t = items.reduce((a, i) => ({ c: a.c + (i.calories || 0), p: a.p + (i.protein || 0) }), { c: 0, p: 0 });
    return `${t.c} cal · ${t.p}g P`;
  };

  const renderProposal = (ch: ProposedChange, i: number) => {
    const color = ch.type === 'add' ? tc.stable : ch.type === 'delete' ? tc.attention : tc.amber;
    const icon = ch.type === 'add' ? 'add-circle-outline' : ch.type === 'delete' ? 'remove-circle-outline' : 'create-outline';
    return (
      <View key={i} style={styles.proposalRow}>
        <View style={[styles.proposalIconWell, { backgroundColor: `${color}1F` }]}>
          <Ionicons name={icon as any} size={15} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.proposalReason}>{ch.reason || ch.type}</Text>
          {ch.items.length > 0 && (
            <Text style={styles.proposalItems}>
              {ch.items.map((it) => it.name).join(', ')} · {macroSummary(ch.items)}
            </Text>
          )}
          {ch.entryId && <Text style={styles.proposalEntryId}>entry {ch.entryId.slice(0, 6)}…</Text>}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={mealChromeStyles.container}>
      <MealHeader
        title="Meal chat"
        subtitle={formatDateFull(paramDate)}
        right={<Ionicons name="sparkles" size={18} color={tc.protein} />}
      />

      {/* No KAV padding: Android adjustResize + rising composer own the lift */}
      <KeyboardAvoidingView style={styles.flex}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.quickRow}>
              {QUICK_PROMPTS.map((p) => (
                <TouchableOpacity key={p} style={styles.quickChip} onPress={() => send(p)} disabled={loading}>
                  <Text style={styles.quickChipText}>{p}</Text>
                </TouchableOpacity>
              ))}
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.role === 'user' ? styles.bubbleUser : styles.bubbleAi]}>
              <Text style={[styles.bubbleText, item.role === 'user' && { color: tc.onAction }]}>{item.text}</Text>
            </View>
          )}
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyWrap}>
                <View style={styles.emptyIconWell}>
                  <Ionicons name="chatbubble-ellipses-outline" size={26} color={tc.protein} />
                </View>
                <Text style={styles.emptyTitle}>Tell me what to change</Text>
                <Text style={styles.emptySub}>
                  "Add a banana to lunch", "remove the chapati", or "make dinner higher protein" — then review my changes before applying.
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            loading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={tc.action} />
                <Text style={styles.loadingText}>AI is reviewing your log…</Text>
              </View>
            ) : null
          }
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />

        {proposed.length > 0 && (
          <View style={styles.proposalCard}>
            <Text style={styles.proposalTitle}>PROPOSED CHANGES</Text>
            {proposed.map(renderProposal)}
            <View style={styles.proposalBtns}>
              <TouchableOpacity style={styles.discardBtn} onPress={() => setProposed([])}>
                <Text style={styles.discardText}>Discard</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.applyBtn} onPress={applyChanges} disabled={applying}>
                {applying ? (
                  <ActivityIndicator size="small" color={tc.onAction} />
                ) : (
                  <Text style={styles.applyText}>Apply {proposed.length > 0 ? `(${proposed.length})` : ''}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}

        <KeyboardRisingComposer style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={'Tell the AI what to add / remove / change…'}
            placeholderTextColor={tc.textMuted}
            multiline
            maxLength={300}
          />
          <VoiceMicButton
            value={input}
            onChangeText={setInput}
            maxLength={300}
            contextualStrings={MEAL_CONTEXTUAL_STRINGS}
            disabled={loading}
            onError={(m) => Alert.alert('Voice input', m)}
            onListeningChange={setDictating}
            accessibilityLabel="Dictate message"
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || loading || dictating) && { opacity: 0.35 }]}
            onPress={() => send(input)}
            disabled={!input.trim() || loading || dictating}
          >
            {loading ? <ActivityIndicator size="small" color={tc.onAction} /> : <Ionicons name="arrow-up" size={16} color={tc.onAction} />}
          </TouchableOpacity>
        </KeyboardRisingComposer>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tc.canvas,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  flex: { flex: 1 },
  appBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 64,
    paddingHorizontal: ts.gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tc.border,
  },
  appBarTitle: { fontSize: 17, fontWeight: '700', color: tc.textPrimary, letterSpacing: -0.3 },
  iconBtn: { padding: 8, borderRadius: tr.full },
  list: { flex: 1 },
  listContent: { padding: ts.gutter, gap: 10, paddingBottom: 16 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: tr.full,
    backgroundColor: tc.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  quickChipText: { fontSize: 11, fontWeight: '600', color: tc.textSecondary },
  bubble: {
    maxWidth: '85%',
    borderRadius: tr.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: tc.action,
    borderBottomRightRadius: 4,
  },
  bubbleAi: {
    alignSelf: 'flex-start',
    backgroundColor: tc.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 13, lineHeight: 19, color: tc.textPrimary },
  emptyWrap: { alignItems: 'center', paddingTop: 50, gap: 10, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: tc.textPrimary },
  emptySub: { fontSize: 12, color: tc.textMuted, textAlign: 'center', lineHeight: 18 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  loadingText: { fontSize: 12, color: tc.textSecondary },
  proposalCard: {
    backgroundColor: tc.surfaceRaised,
    borderTopLeftRadius: tr.xl,
    borderTopRightRadius: tr.xl,
    padding: ts.gutter,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.borderFocus,
  },
  proposalTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: tc.textMuted,
    letterSpacing: 1.4,
  },
  proposalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  proposalIconWell: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconWell: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: tc.proteinBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proposalReason: { fontSize: 13, fontWeight: '600', color: tc.textPrimary },
  proposalItems: { fontSize: 11, color: tc.textMuted, marginTop: 1 },
  proposalEntryId: { fontSize: 9, color: tc.textMuted, marginTop: 1 },
  proposalBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  discardBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: tr.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  discardText: { fontSize: 13, fontWeight: '600', color: tc.textSecondary },
  applyBtn: {
    flex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: tr.lg,
    backgroundColor: tc.action,
  },
  applyText: { fontSize: 13, fontWeight: '700', color: tc.onAction },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: ts.gutter,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
    backgroundColor: tc.canvas,
  },
  input: {
    flex: 1,
    backgroundColor: tc.surface,
    borderRadius: tr.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: tc.textPrimary,
    fontSize: 13,
    maxHeight: 80,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: tc.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
