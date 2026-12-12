/**
 * themeStore — the persisted appearance choice (More tab → Appearance).
 *
 * `chosen` is what the user picked; `initialThemeMode` is what this launch
 * booted with. They differ only between toggling and the next cold start,
 * which is when the light/dark designs actually swap (see themeMode.ts
 * for why mobile can't restyle already-created style sheets in-session).
 * The choice persists in AsyncStorage under THEME_MODE_KEY and is read by
 * the entry bootstrap before the app loads.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import {
  THEME_MODE_KEY,
  initialThemeMode,
  setCurrentThemeMode,
  type ThemeMode,
} from './themeMode';

interface ThemeState {
  /** The persisted preference — what the More-tab switch shows. */
  chosen: ThemeMode;
  setMode: (mode: ThemeMode) => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  chosen: initialThemeMode,
  setMode: async (mode) => {
    set({ chosen: mode });
    setCurrentThemeMode(mode);
    try {
      await AsyncStorage.setItem(THEME_MODE_KEY, mode);
    } catch (e) {
      __DEV__ && console.warn('[themeStore] could not persist mode', e);
    }
  },
}));
