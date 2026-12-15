/**
 * CalendarPicker — the date picker.
 *
 * Month grid adapted from Astryx Calendar (Meta Platforms, Inc. — MIT;
 * ui-moments astryx-calendar): fixed six-row grid, adjacent-month days
 * muted, today ringed, selected day filled. Meridian extras kept from the
 * previous picker: typed YYYY-MM-DD entry (tap the header date) and a
 * month/year jump (tap the month label). Picking a day commits
 * immediately, preserving any time-of-day carried in `selected`.
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates — MIT License.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Modal } from './KeyboardModal';
import { Ionicons } from '@expo/vector-icons';

import { tc, tr } from '../theme/tracend';
import MonthGrid from './MonthGrid';

interface CalendarPickerProps {
  visible: boolean;
  selected: Date;
  onSelect: (d: Date) => void;
  onClose: () => void;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromYMD(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const date = new Date(y, mo, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return null;
  return date;
}

export default function CalendarPicker({ visible, selected, onSelect, onClose }: CalendarPickerProps) {
  const [month, setMonth] = useState(() => new Date(selected));
  const [view, setView] = useState<'day' | 'year' | 'month'>('day');
  const [inputMode, setInputMode] = useState(false);
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    if (visible) {
      setMonth(new Date(selected));
      setView('day');
      setInputMode(false);
      setInputValue(toYMD(new Date(selected)));
    }
  }, [visible, selected]);

  const today = useMemo(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);

  const changeMonth = (offset: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  };

  const years = useMemo(() => {
    const current = today.getFullYear();
    const arr: number[] = [];
    for (let y = current - 100; y <= current + 10; y++) arr.push(y);
    return arr;
  }, [today]);

  const handleCommit = (d: Date) => {
    onSelect(d);
    onClose();
  };

  /**
   * The day grid (and the typed YYYY-MM-DD) is midnight-only, but callers such
   * as the task form carry a chosen time-of-day in `selected`. Keep it, so
   * picking a date never silently resets the time to 12:00 am.
   */
  const keepSelectedTime = (day: Date): Date => {
    const merged = new Date(day);
    merged.setHours(selected.getHours(), selected.getMinutes(), selected.getSeconds(), 0);
    return merged;
  };

  const commitInput = () => {
    const parsed = fromYMD(inputValue);
    if (parsed) handleCommit(keepSelectedTime(parsed));
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.card}>
          {/* Header — the selected date (tap to type YYYY-MM-DD) */}
          <View style={styles.header}>
            {inputMode ? (
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={inputValue}
                  onChangeText={setInputValue}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={tc.textMuted}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                  autoFocus
                  onSubmitEditing={commitInput}
                  onBlur={commitInput}
                />
                <Pressable style={styles.checkBtn} onPress={commitInput} accessibilityLabel="Confirm typed date">
                  <Ionicons name="checkmark" size={18} color={tc.onAction} />
                </Pressable>
              </View>
            ) : (
              <Pressable style={{ flex: 1 }} onPress={() => setInputMode(true)} accessibilityLabel="Type a date">
                <Text style={styles.headerLabel}>
                  {MONTHS_SHORT[selected.getMonth()]} {selected.getFullYear()}
                </Text>
                <Text style={styles.headerValue}>
                  {selected.toLocaleDateString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close calendar"
            >
              <Ionicons name="close" size={18} color={tc.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {view === 'day' ? (
              <>
                {/* Astryx-style header: prev / centred month label / next */}
                <View style={styles.monthNav}>
                  <Pressable
                    style={styles.navBtn}
                    onPress={() => changeMonth(-1)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Previous month"
                  >
                    <Ionicons name="chevron-back" size={18} color={tc.textPrimary} />
                  </Pressable>
                  <Pressable style={styles.monthLabelBtn} onPress={() => setView('year')} accessibilityLabel="Jump to month or year">
                    <Text style={styles.monthLabel}>
                      {MONTHS[month.getMonth()]} {month.getFullYear()}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.navBtn}
                    onPress={() => changeMonth(1)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Next month"
                  >
                    <Ionicons name="chevron-forward" size={18} color={tc.textPrimary} />
                  </Pressable>
                </View>

                <MonthGrid
                  month={month}
                  selected={selected}
                  onDayPress={(day) => handleCommit(keepSelectedTime(day))}
                />
              </>
            ) : (
              <View style={styles.gridList}>
                {view === 'year'
                  ? years.map((y) => (
                      <Pressable
                        key={y}
                        style={[styles.gridCell, y === month.getFullYear() && styles.gridCellActive]}
                        onPress={() => {
                          setMonth(new Date(y, month.getMonth(), 1));
                          setView('month');
                        }}
                      >
                        <Text
                          style={[
                            styles.gridCellText,
                            y === month.getFullYear() && styles.gridCellTextActive,
                          ]}
                        >
                          {y}
                        </Text>
                      </Pressable>
                    ))
                  : MONTHS_SHORT.map((m, i) => (
                      <Pressable
                        key={m}
                        style={[styles.gridCell, i === month.getMonth() && styles.gridCellActive]}
                        onPress={() => {
                          setMonth(new Date(month.getFullYear(), i, 1));
                          setView('day');
                        }}
                      >
                        <Text
                          style={[
                            styles.gridCellText,
                            i === month.getMonth() && styles.gridCellTextActive,
                          ]}
                        >
                          {m}
                        </Text>
                      </Pressable>
                    ))}
              </View>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable style={[styles.actionBtn, styles.cancelBtn]} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, styles.doneBtn]} onPress={() => handleCommit(selected)}>
              <Text style={styles.doneText}>Select</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(4,4,6,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: tc.surface,
    borderRadius: tr.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 10,
  },
  headerLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: tc.protein,
  },
  headerValue: {
    marginTop: 3,
    fontSize: 24,
    fontWeight: '700',
    color: tc.textPrimary,
    letterSpacing: -0.5,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tc.surfaceTinted,
    marginLeft: 10,
  },
  inputRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    height: 46,
    fontSize: 18,
    fontWeight: '700',
    color: tc.textPrimary,
    backgroundColor: tc.surfaceTinted,
    borderRadius: tr.lg,
    paddingHorizontal: 14,
    textAlign: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  checkBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tc.action,
  },
  body: {
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabelBtn: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  monthLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: tc.textPrimary,
    textAlign: 'center',
  },
  gridList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  gridCell: {
    width: '25%',
    aspectRatio: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tr.DEFAULT,
  },
  gridCellActive: {
    backgroundColor: tc.proteinBg,
  },
  gridCellText: {
    fontSize: 14,
    fontWeight: '500',
    color: tc.textPrimary,
  },
  gridCellTextActive: {
    color: tc.protein,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tc.border,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: tr.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
    backgroundColor: tc.surfaceTinted,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: tc.textSecondary,
  },
  doneBtn: {
    backgroundColor: tc.action,
  },
  doneText: {
    fontSize: 14,
    fontWeight: '700',
    color: tc.onAction,
  },
});
