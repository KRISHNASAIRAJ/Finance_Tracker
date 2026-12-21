/**
 * WeekPlanningScreen - the week's tasks and events, each with three
 * reminders (the day before, that morning, an hour before).
 *
 * One screen: a week strip, the selected day's plan, and a sheet to add
 * something with a place, a time and any other information.
 */
import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';

import { mc, mr } from '../../../shared/theme/meridian';
import { Card, Label, PressScale, Screen, TopBar } from '../../../shared/components/meridian';
import DateTimePicker from '../../../shared/components/DateTimePicker';
import { scheduleLocal } from '../../../services/notificationService';
import type { TasksStackParamList } from '../../../navigation/RootNavigator';
import { useWeekPlanStore } from '../weekPlanStore';
import {
  dayKey,
  eventsOn,
  reminderLabel,
  reminderTimes,
  weekDays,
  weekStart,
} from '../weekPlanning';

type NavigationProp = NativeStackNavigationProp<TasksStackParamList, 'WeekPlanning'>;

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function WeekPlanningScreen() {
  const navigation = useNavigation<NavigationProp>();
  const events = useWeekPlanStore((s) => s.events);
  const addEvent = useWeekPlanStore((s) => s.addEvent);
  const removeEvent = useWeekPlanStore((s) => s.removeEvent);

  const [anchor, setAnchor] = useState(() => weekStart(new Date()));
  const days = useMemo(() => weekDays(anchor), [anchor]);
  const [selectedDay, setSelectedDay] = useState(() => dayKey(new Date()));

  const [sheetOpen, setSheetOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return d;
  });
  const [pickerOpen, setPickerOpen] = useState(false);

  const selectedDate = new Date(`${selectedDay}T12:00:00`);
  const dayEvents = useMemo(() => eventsOn(events, selectedDate), [events, selectedDate]);

  const shiftWeek = (dir: -1 | 1) => {
    const next = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + dir * 7);
    setAnchor(next);
    setSelectedDay(dayKey(next));
  };

  const openAdd = () => {
    setTitle('');
    setPlace('');
    setNotes('');
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    setAt(d);
    setSheetOpen(true);
  };

  const save = () => {
    const name = title.trim();
    if (!name) return;
    const iso = at.toISOString();
    const id = addEvent({ title: name, place: place.trim(), at: iso, notes: notes.trim() });
    // The three reminders: 1 day before, that morning, 1 hour before.
    for (const t of reminderTimes(iso)) {
      scheduleLocal(
        name,
        [place.trim(), notes.trim()].filter(Boolean).join(' · ') || 'Week plan',
        t,
        'task_reminders',
        { screen: 'WeekPlanning', eventId: id, dedupKey: `weekplan:${id}:${t.getTime()}` },
      ).catch(() => {});
    }
    setSheetOpen(false);
    setSelectedDay(dayKey(at));
  };

  const remove = async (id: string) => {
    removeEvent(id);
    // Drop the armed reminders with it (best effort).
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      for (const n of all) {
        const key = n?.content?.data?.dedupKey;
        if (typeof key === 'string' && key.startsWith(`weekplan:${id}:`)) {
          await Notifications.cancelScheduledNotificationAsync(n.identifier);
        }
      }
    } catch {
      // Best effort: a stale reminder is better than losing the delete.
    }
  };

  const timeLabel = (d: Date) =>
    d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

  return (
    <Screen bottomInset={36}>
      <TopBar title="Week planning" onBack={() => navigation.goBack()} variant="center" />

      {/* Week strip */}
      <View style={styles.weekBar}>
        {days.map((d, i) => {
          const key = dayKey(d);
          const active = key === selectedDay;
          const isToday = key === dayKey(new Date());
          const count = eventsOn(events, d).length;
          return (
            <PressScale
              key={key}
              onPress={() => setSelectedDay(key)}
              scale={0.94}
              wrapStyle={styles.dayChipWrap}
              style={[styles.dayChip, active && styles.dayChipActive]}
              accessibilityLabel={`${d.toDateString()}${count ? `, ${count} planned` : ''}`}
            >
              <Text style={[styles.dayName, active && styles.dayNameActive]}>{DAY_LETTERS[i]}</Text>
              <Text
                style={[
                  styles.dayNum,
                  isToday && !active && styles.dayNumToday,
                  active && styles.dayNumActive,
                ]}
              >
                {d.getDate()}
              </Text>
              <View
                style={[
                  styles.dayDot,
                  count > 0 && (active ? styles.dayDotActive : styles.dayDotOn),
                ]}
              />
            </PressScale>
          );
        })}
      </View>

      <View style={styles.weekNav}>
        <PressScale onPress={() => shiftWeek(-1)} scale={0.9} style={styles.weekArrow} accessibilityLabel="Previous week">
          <Ionicons name="chevron-back" size={18} color={mc.textDim} />
        </PressScale>
        <Text style={styles.weekLabel}>
          {anchor.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} –{' '}
          {days[6].toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </Text>
        <PressScale onPress={() => shiftWeek(1)} scale={0.9} style={styles.weekArrow} accessibilityLabel="Next week">
          <Ionicons name="chevron-forward" size={18} color={mc.textDim} />
        </PressScale>
      </View>

      <View style={styles.head}>
        <Text style={styles.dayTitle}>
          {selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}
        </Text>
        <PressScale onPress={openAdd} scale={0.96} style={styles.addBtn} accessibilityLabel="Plan a task or event">
          <Ionicons name="add" size={16} color={mc.white} />
          <Text style={styles.addText}>Plan</Text>
        </PressScale>
      </View>

      {dayEvents.length === 0 ? (
        <Card>
          <Text style={styles.empty}>Nothing planned for this day.</Text>
        </Card>
      ) : (
        dayEvents.map((e) => (
          <Card key={e.id} style={styles.eventCard}>
            <View style={styles.eventTime}>
              <Text style={styles.eventTimeText}>{timeLabel(new Date(e.at))}</Text>
            </View>
            <View style={styles.eventMain}>
              <Text style={styles.eventTitle} numberOfLines={2}>{e.title}</Text>
              {e.place ? (
                <View style={styles.eventMeta}>
                  <Ionicons name="location-outline" size={11} color={mc.textDim} />
                  <Text style={styles.eventMetaText} numberOfLines={1}>{e.place}</Text>
                </View>
              ) : null}
              {e.notes ? <Text style={styles.eventNotes} numberOfLines={2}>{e.notes}</Text> : null}
              <View style={styles.reminderRow}>
                {reminderTimes(e.at).map((t) => (
                  <Text key={t.getTime()} style={styles.reminderChip}>
                    {reminderLabel(t, e.at)}
                  </Text>
                ))}
              </View>
            </View>
            <PressScale
              onPress={() => remove(e.id)}
              scale={0.9}
              style={styles.deleteBtn}
              accessibilityLabel={`Delete ${e.title}`}
            >
              <Ionicons name="trash-outline" size={15} color={mc.redSoft} />
            </PressScale>
          </Card>
        ))
      )}

      {/* Add sheet */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Plan</Text>
              <PressScale
                onPress={() => setSheetOpen(false)}
                scale={0.9}
                style={styles.sheetClose}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color={mc.textDim} />
              </PressScale>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetBody}
            >
              <View style={styles.field}>
                <Label small>WHAT</Label>
                <TextInput
                  style={styles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Dentist, gym, submit report"
                  placeholderTextColor={mc.textGhost}
                  autoFocus
                />
              </View>
              <View style={styles.field}>
                <Label small>WHERE</Label>
                <TextInput
                  style={styles.input}
                  value={place}
                  onChangeText={setPlace}
                  placeholder="Place"
                  placeholderTextColor={mc.textGhost}
                />
              </View>
              <View style={styles.field}>
                <Label small>WHEN</Label>
                <PressScale
                  onPress={() => setPickerOpen(true)}
                  scale={0.98}
                  style={styles.whenBtn}
                  accessibilityLabel="Choose date and time"
                >
                  <Ionicons name="calendar-outline" size={16} color={mc.redSoft} />
                  <Text style={styles.whenText}>
                    {at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                    {timeLabel(at)}
                  </Text>
                </PressScale>
              </View>
              <View style={styles.field}>
                <Label small>ANY OTHER INFORMATION</Label>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Anything to carry: documents, phone number..."
                  placeholderTextColor={mc.textGhost}
                  multiline
                  textAlignVertical="top"
                />
              </View>
              <View style={styles.reminderRow}>
                {reminderTimes(at.toISOString()).map((t) => (
                  <Text key={t.getTime()} style={styles.reminderChip}>
                    {reminderLabel(t, at.toISOString())}
                  </Text>
                ))}
              </View>
              <PressScale onPress={save} scale={0.98} style={styles.saveBtn} accessibilityLabel="Add to the week">
                <Text style={styles.saveText}>Add to week</Text>
              </PressScale>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <DateTimePicker
        visible={pickerOpen}
        selected={at}
        onSelect={(d) => {
          setAt(d);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  weekBar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  dayChipWrap: { width: '13.4%' },
  dayChip: {
    alignItems: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: mc.raised,
  },
  dayChipActive: { backgroundColor: mc.red },
  dayName: { fontSize: 10, fontWeight: '600', color: mc.textDim },
  dayNameActive: { color: '#FFFFFF' },
  dayNum: { fontSize: 15, fontWeight: '600', color: mc.text },
  dayNumToday: { color: mc.redSoft },
  dayNumActive: { color: '#FFFFFF' },
  dayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dayDotOn: { backgroundColor: mc.textDim },
  dayDotActive: { backgroundColor: '#FFFFFF' },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  weekArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  weekLabel: { fontSize: 12.5, fontWeight: '500', color: mc.textDim },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  dayTitle: { fontSize: 17, fontWeight: '600', color: mc.text, letterSpacing: -0.2 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: mc.red,
  },
  addText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  empty: { fontSize: 13, color: mc.textDim },
  eventCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  eventTime: {
    minWidth: 58,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: mc.raised,
    alignItems: 'center',
  },
  eventTimeText: { fontSize: 11, fontWeight: '600', color: mc.textDim },
  eventMain: { flex: 1, minWidth: 0, gap: 3 },
  eventTitle: { fontSize: 15, fontWeight: '500', color: mc.text },
  eventMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  eventMetaText: { fontSize: 11.5, color: mc.textDim, flexShrink: 1 },
  eventNotes: { fontSize: 11.5, color: mc.textDim },
  reminderRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  reminderChip: {
    fontSize: 10,
    fontWeight: '500',
    color: mc.textDim,
    backgroundColor: mc.raised,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: mr.tag,
    overflow: 'hidden',
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: mc.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 18,
    maxHeight: '92%',
    gap: 10,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 20, fontWeight: '600', color: mc.text },
  sheetClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: { gap: 12, paddingBottom: 4 },
  field: { gap: 6 },
  input: {
    backgroundColor: mc.raised,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: mc.text,
  },
  notesInput: { minHeight: 64, paddingTop: 12 },
  whenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: mc.raised,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  whenText: { fontSize: 14, fontWeight: '500', color: mc.text },
  saveBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  saveText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
});
