/**
 * clockAlarm - JS bridge to the phone's own Clock app (Android).
 *
 * The sleep card's schedule is written as REAL alarms in the Clock app
 * (AlarmClock.ACTION_SET_ALARM), so the system rings, snoozes and dismisses
 * them. This app never rings an alarm itself.
 *
 * Degrades gracefully: on iOS / Expo Go (module missing) every call resolves
 * to false and `isClockAlarmAvailable()` returns false, so the card hides the
 * control instead of pretending to set anything.
 */
import { NativeModules, Platform } from 'react-native';

export interface ClockAlarmRequest {
  hour: number;
  minute: number;
  /** Calendar weekday constants (1 = Sunday … 7 = Saturday); empty = one-shot. */
  days: number[];
  label: string;
  /** true = ask the Clock app to save without showing its editor. */
  skipUi?: boolean;
}

const ClockAlarmModule = NativeModules.ClockAlarm as
  | {
      isAvailable: () => Promise<boolean>;
      setAlarm: (
        hour: number,
        minute: number,
        days: number[],
        label: string,
        skipUi: boolean
      ) => Promise<boolean>;
      showAlarms: () => Promise<boolean>;
    }
  | undefined;

/** True when the native bridge exists (the Android build). */
export function isClockAlarmAvailable(): boolean {
  return Platform.OS === 'android' && !!ClockAlarmModule;
}

/** Create one alarm in the Clock app. Resolves false when it could not. */
export async function setClockAlarm(req: ClockAlarmRequest): Promise<boolean> {
  if (!ClockAlarmModule) return false;
  try {
    return await ClockAlarmModule.setAlarm(
      req.hour,
      req.minute,
      req.days,
      req.label,
      req.skipUi !== false
    );
  } catch {
    return false;
  }
}

/** Open the Clock app's alarm list. */
export async function openClockAlarms(): Promise<boolean> {
  if (!ClockAlarmModule) return false;
  try {
    return await ClockAlarmModule.showAlarms();
  } catch {
    return false;
  }
}
