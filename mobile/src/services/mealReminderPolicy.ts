/**
 * Meal reminders default to OFF after an app update.
 *
 * A new build must not start pinging on its own: when the native build
 * version differs from the last one this policy saw, the meal-reminder toggle
 * is switched off once. The user can turn it back on any time from Meal
 * Logger. The first run after install only records the build (it does not
 * change the default).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';

import { useMealStore } from '../modules/meals/store';

const BUILD_KEY = 'meridian-meal-reminder-build';

export async function applyMealReminderUpdatePolicy(): Promise<void> {
  try {
    const build =
      Application.nativeBuildVersion ?? Application.nativeApplicationVersion ?? '';
    if (!build) return;
    const stored = await AsyncStorage.getItem(BUILD_KEY);
    if (stored && stored !== build) {
      useMealStore.getState().setMealRemindersEnabled(false);
    }
    if (stored !== build) await AsyncStorage.setItem(BUILD_KEY, build);
  } catch (e) {
    /* storage / native module unavailable — keep the current setting */
    __DEV__ && console.warn('[mealReminderPolicy] suppressed error', e);
  }
}
