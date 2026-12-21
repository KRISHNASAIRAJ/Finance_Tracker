/**
 * weekPlanStore - the week's planned tasks and events, kept on the device.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { WeekPlanEvent } from './weekPlanning';

interface WeekPlanState {
  events: WeekPlanEvent[];
  /** Add an event; returns its id. */
  addEvent: (input: Omit<WeekPlanEvent, 'id' | 'createdAt'>) => string;
  removeEvent: (id: string) => void;
}

export const useWeekPlanStore = create<WeekPlanState>()(
  persist(
    (set) => ({
      events: [],
      addEvent: (input) => {
        const id = `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const event: WeekPlanEvent = { ...input, id, createdAt: new Date().toISOString() };
        set((s) => ({ events: [...s.events, event] }));
        return id;
      },
      removeEvent: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),
    }),
    {
      name: 'meridian-week-plan',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
