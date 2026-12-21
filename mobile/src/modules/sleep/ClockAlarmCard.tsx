/**
 * ClockAlarmCard - the sleep card's clock and the phone's real alarms.
 *
 * A live clock (analog dial + big digital time) with two repeating alarms:
 * Mon-Wed and the rest of the week, each with its own time and switch.
 * "Set in Clock" writes them into the phone's own Clock app through
 * services/clockAlarm - the system rings, snoozes and dismisses them, this
 * app never rings an alarm itself.
 *
 * After a successful write the action turns into "In Clock" and opens the
 * Clock app's alarm list instead: Android has no API to delete an alarm, so
 * re-sending the same schedule would only pile up duplicates.
 *
 * Design follows the Meridian/OxygenOS language: flat card, pill controls,
 * violet (the sleep accent) saved for the alarm states.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Circle, Line } from 'react-native-svg';

import { Card, Label, PressScale, Toggle } from '../../shared/components/meridian';
import TimePicker from '../../shared/components/TimePicker';
import { mc } from '../../shared/theme/meridian';
import { useSleepStore } from './store';
import {
  CLOCK_ALARM_GROUPS,
  clockAlarmKey,
  clockAlarmPlan,
  formatAlarmTime,
  type ClockAlarmGroupKey,
} from './clockAlarm';
import {
  isClockAlarmAvailable,
  openClockAlarms,
  setClockAlarm,
} from '../../services/clockAlarm';
import { pushSleepWidget } from '../../services/sleepWidget';

/** The round dial: face, 12 ticks and three hands for the current time. */
function AnalogClock({ now, size = 88 }: { now: Date; size?: number }) {
  const c = size / 2;
  const r = c - 1;
  const deg = (d: number) => ((d - 90) * Math.PI) / 180;
  const pt = (d: number, len: number) => ({
    x: c + Math.cos(deg(d)) * len,
    y: c + Math.sin(deg(d)) * len,
  });
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const hourEnd = pt(((hours % 12) + minutes / 60) * 30, r * 0.46);
  const minuteEnd = pt(minutes * 6, r * 0.68);
  const secondEnd = pt(seconds * 6, r * 0.76);

  return (
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} fill={mc.raised} stroke={mc.line} strokeWidth={1} />
      {Array.from({ length: 12 }, (_, i) => {
        const major = i % 3 === 0;
        const a = pt(i * 30, r - (major ? 3 : 5));
        const b = pt(i * 30, r - (major ? 9 : 7));
        return (
          <Line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={major ? mc.textDim : mc.lineSoft}
            strokeWidth={major ? 2 : 1}
            strokeLinecap="round"
          />
        );
      })}
      <Line x1={c} y1={c} x2={hourEnd.x} y2={hourEnd.y} stroke={mc.text} strokeWidth={3.4} strokeLinecap="round" />
      <Line x1={c} y1={c} x2={minuteEnd.x} y2={minuteEnd.y} stroke={mc.text} strokeWidth={2.2} strokeLinecap="round" />
      <Line x1={c} y1={c} x2={secondEnd.x} y2={secondEnd.y} stroke={mc.violet} strokeWidth={1.2} strokeLinecap="round" />
      <Circle cx={c} cy={c} r={2.8} fill={mc.violet} />
    </Svg>
  );
}

/** Minutes from midnight → a Date today (the time picker's input). */
function dateFromMinutes(minutesFromMidnight: number): Date {
  const d = new Date();
  d.setHours(Math.floor(minutesFromMidnight / 60) % 24, minutesFromMidnight % 60, 0, 0);
  return d;
}

export default function ClockAlarmCard() {
  const clockAlarm = useSleepStore((s) => s.clockAlarm);
  const setClockAlarmGroup = useSleepStore((s) => s.setClockAlarmGroup);
  const markClockAlarmsSynced = useSleepStore((s) => s.markClockAlarmsSynced);

  const [now, setNow] = useState(() => new Date());
  const [picking, setPicking] = useState<ClockAlarmGroupKey | null>(null);
  const [busy, setBusy] = useState(false);
  const focused = useIsFocused();

  // One tick a second while the card is on screen - the seconds hand moves,
  // the minute roll-over keeps the big time exact. Paused when it is not.
  useEffect(() => {
    if (!focused) return;
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [focused]);

  const timeLabel = now.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const dateLabel = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  const syncKey = useMemo(() => clockAlarmKey(clockAlarm), [clockAlarm]);
  const synced = clockAlarm.lastSyncedKey === syncKey;
  const anyEnabled = CLOCK_ALARM_GROUPS.some((g) => clockAlarm[g.key].enabled);
  const available = isClockAlarmAvailable();

  const picked = picking ? clockAlarm[picking] : null;

  const applyAlarms = async () => {
    if (synced) {
      openClockAlarms();
      return;
    }
    const plan = clockAlarmPlan(clockAlarm);
    if (plan.length === 0) return;
    setBusy(true);
    let ok = true;
    for (const alarm of plan) {
      const done = await setClockAlarm(alarm);
      ok = done && ok;
    }
    setBusy(false);
    if (ok) {
      markClockAlarmsSynced(syncKey);
      // The Clock & Sleep widget shows the system's next alarm - refresh it
      // so the new alarms appear there right away.
      pushSleepWidget().catch(() => {});
    } else {
      Alert.alert('No Clock app found');
    }
  };

  const canAct = available && (synced || anyEnabled) && !busy;

  return (
    <Card>
      <Label>CLOCK</Label>

      <View style={styles.clockRow}>
        <View style={styles.clockText}>
          <Text style={styles.bigTime} numberOfLines={1} adjustsFontSizeToFit>
            {timeLabel}
          </Text>
          <Text style={styles.dateText}>{dateLabel}</Text>
        </View>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AnalogClock now={now} />
        </View>
      </View>

      <View style={styles.alarmList}>
        {CLOCK_ALARM_GROUPS.map((g) => {
          const group = clockAlarm[g.key];
          const time = formatAlarmTime(group.hour, group.minute);
          return (
            <View key={g.key} style={styles.alarmRow}>
              <PressScale
                onPress={() => setPicking(g.key)}
                scale={0.98}
                style={styles.alarmMain}
                accessibilityLabel={`${g.name} alarm, ${time}. Change time`}
              >
                <View style={styles.dayPills}>
                  {g.shortDays.map((d) => (
                    <View key={d} style={[styles.dayPill, group.enabled && styles.dayPillOn]}>
                      <Text style={[styles.dayPillText, group.enabled && styles.dayPillTextOn]}>
                        {d}
                      </Text>
                    </View>
                  ))}
                </View>
                <Text style={[styles.alarmTime, !group.enabled && styles.alarmTimeOff]}>
                  {time}
                </Text>
              </PressScale>
              <Toggle
                width={52}
                accent={mc.violet}
                value={group.enabled}
                onChange={(v) => setClockAlarmGroup(g.key, { enabled: v })}
                accessibilityLabel={`${g.name} alarm`}
              />
            </View>
          );
        })}
      </View>

      {available ? (
        <PressScale
          onPress={applyAlarms}
          disabled={!canAct}
          scale={0.97}
          style={[styles.setBtn, !canAct && styles.setBtnOff]}
          accessibilityLabel={
            synced ? 'Open the Clock app alarms' : 'Set these alarms in the Clock app'
          }
          accessibilityState={{ disabled: !canAct, busy }}
        >
          <Ionicons name={synced ? 'checkmark' : 'alarm-outline'} size={17} color={mc.ink} />
          <Text style={styles.setBtnText}>
            {busy ? 'Setting…' : synced ? 'In Clock' : 'Set in Clock'}
          </Text>
        </PressScale>
      ) : null}

      <TimePicker
        visible={!!picking}
        selected={picked ? dateFromMinutes(picked.hour * 60 + picked.minute) : new Date()}
        onSelect={(d) => {
          if (picking) setClockAlarmGroup(picking, { hour: d.getHours(), minute: d.getMinutes() });
        }}
        onClose={() => setPicking(null)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
  },
  clockText: {
    flex: 1,
  },
  bigTime: {
    fontSize: 40,
    fontWeight: '300',
    color: mc.text,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  },
  dateText: {
    fontSize: 12,
    color: mc.textDim,
    marginTop: 2,
  },

  alarmList: {
    marginTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: mc.line,
  },
  alarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: mc.line,
  },
  alarmMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  dayPills: {
    flexDirection: 'row',
    gap: 4,
  },
  dayPill: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  dayPillOn: {
    backgroundColor: mc.violetDim,
  },
  dayPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: mc.textDim,
  },
  dayPillTextOn: {
    color: mc.violet,
  },
  alarmTime: {
    fontSize: 17,
    fontWeight: '500',
    color: mc.text,
    fontVariant: ['tabular-nums'],
    marginLeft: 'auto',
    marginRight: 4,
  },
  alarmTimeOff: {
    color: mc.textDim,
  },

  setBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    height: 46,
    borderRadius: 23,
    backgroundColor: mc.violet,
  },
  setBtnOff: {
    opacity: 0.45,
  },
  setBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: mc.ink,
  },
});
