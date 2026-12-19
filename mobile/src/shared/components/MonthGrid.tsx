/**
 * MonthGrid — one-month day grid adapted from Astryx Calendar
 * (Meta Platforms, Inc. — MIT; ui-moments astryx-calendar example).
 *
 * Fixed six-row grid (consistent height month to month), Sunday week
 * start, adjacent-month days shown muted and not selectable (Astryx
 * behaviour), today drawn as a thin ring, the selected day as a filled
 * circle. Colours come from the Meridian tokens: dark keeps the original
 * monochrome design (white fill), light uses the signal orange, matching
 * the dual-theme system.
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates — MIT License.
 * Astryx CalendarShowcase / Calendar styles adapted for React Native.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tc } from '../theme/tracend';
import { IS_LIGHT } from '../theme/themeMode';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export interface MonthGridProps {
  /** Any date inside the month to show. */
  month: Date;
  /** Currently selected date (filled circle). */
  selected: Date;
  /** Called with a local-midnight Date for in-month day taps. */
  onDayPress: (day: Date) => void;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export default function MonthGrid({ month, selected, onDayPress }: MonthGridProps) {
  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  const today = useMemo(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);

  const selectedFill = IS_LIGHT ? tc.signal : tc.action;
  const selectedText = IS_LIGHT ? '#FFFFFF' : tc.onAction;

  return (
    <View>
      <View style={styles.weekRow}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={styles.weekLabel}>{d}</Text>
        ))}
      </View>
      <View style={styles.grid}>
        {cells.map((day) => {
          const outside = day.getMonth() !== month.getMonth();
          const isSelected = sameDay(day, selected);
          const isToday = sameDay(day, today);
          const label = day.toLocaleDateString('en-IN', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
          return (
            <Pressable
              key={day.toISOString()}
              style={styles.cell}
              disabled={outside}
              accessibilityLabel={label}
              accessibilityState={{ selected: isSelected, disabled: outside }}
              onPress={() => onDayPress(day)}
            >
              {({ pressed }) => (
                <View
                  style={[
                    styles.day,
                    isSelected && { backgroundColor: selectedFill },
                    isToday && !isSelected && styles.dayToday,
                    pressed && !outside && !isSelected && styles.dayPressed,
                    outside && styles.dayOutside,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      isSelected && { color: selectedText, fontWeight: '700' },
                      outside && styles.dayTextOutside,
                    ]}
                  >
                    {day.getDate()}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  weekRow: {
    flexDirection: 'row',
    height: 36,
    paddingBottom: 4,
  },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    color: tc.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.2857%',
    aspectRatio: 1,
    padding: 2,
  },
  day: {
    flex: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayToday: {
    borderWidth: 1,
    borderColor: tc.borderStrong,
  },
  dayPressed: {
    backgroundColor: tc.surfaceTinted,
  },
  dayOutside: {
    opacity: 0.5,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '500',
    color: tc.textPrimary,
  },
  dayTextOutside: {
    color: tc.textSecondary,
  },
});
