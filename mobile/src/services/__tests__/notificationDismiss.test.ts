/**
 * Notification clearing — a resolved task must clear BOTH its scheduled
 * alarm and the copy already posted in the phone's notification panel;
 * unrelated posted notifications must be left alone.
 */
jest.mock('expo-notifications', () => {
  const scheduled: any[] = [];
  const presented: any[] = [];
  const dismissed: string[] = [];
  let seq = 0;
  return {
    __scheduled: scheduled,
    __presented: presented,
    __dismissed: dismissed,
    __reset: () => {
      scheduled.length = 0;
      presented.length = 0;
      dismissed.length = 0;
      seq = 0;
    },
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn(async () => {}),
    setNotificationCategoryAsync: jest.fn(async () => {}),
    getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    scheduleNotificationAsync: jest.fn(async (request: any) => {
      const identifier = `n-${++seq}`;
      scheduled.push({ identifier, content: request.content, trigger: request.trigger });
      return identifier;
    }),
    getAllScheduledNotificationsAsync: jest.fn(async () => [...scheduled]),
    getAllPresentedNotificationsAsync: jest.fn(async () => [...presented]),
    dismissNotificationAsync: jest.fn(async (id: string) => {
      dismissed.push(id);
      const i = presented.findIndex((n) => n.identifier === id);
      if (i >= 0) presented.splice(i, 1);
    }),
    cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
      const i = scheduled.findIndex((n) => n.identifier === id);
      if (i >= 0) scheduled.splice(i, 1);
    }),
    cancelAllScheduledNotificationsAsync: jest.fn(async () => { scheduled.length = 0; }),
    AndroidImportance: { HIGH: 4, DEFAULT: 3 },
    AndroidNotificationPriority: { HIGH: 5 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
  };
});

const mockTasks: any[] = [];

jest.mock('../../modules/tasks/store', () => ({
  useTasksStore: { getState: () => ({ tasks: mockTasks }) },
}));
jest.mock('../../modules/finance/store', () => ({
  useFinanceStore: {
    getState: () => ({ transactions: [], cards: [], receivables: [], fixedExpenses: [] }),
  },
  effectiveBillAmount: () => 0,
}));
jest.mock('../../modules/meals/store', () => ({
  useMealStore: { getState: () => ({ mealRemindersEnabled: false, entries: [] }) },
}));
jest.mock('../../modules/garage/store', () => ({
  useGarageStore: {
    getState: () => ({ vehicles: [], fills: [], maintenance: [], serviceReminderSettings: {} }),
  },
}));
jest.mock('../../modules/personal/store', () => ({
  usePersonalStore: { getState: () => ({ buyListItems: [], groceryItems: [], routineEssentials: [] }) },
}));

import {
  cancelTaskReminder,
  dismissNotificationByIdentifier,
  dismissPresentedByDedupKey,
} from '../notificationService';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const N: any = require('expo-notifications');

beforeEach(() => {
  N.__reset();
  jest.clearAllMocks();
  mockTasks.length = 0;
});

it('resolving a task dismisses its posted notification and cancels its alarm', async () => {
  const dueMs = Date.now() + 60_000;
  N.__scheduled.push({
    identifier: 'alarm-1',
    content: { data: { taskId: 't1', dedupKey: `taskdue_t1_${dueMs}` } },
  });
  N.__presented.push({
    identifier: 'posted-1',
    content: { data: { taskId: 't1', dedupKey: `taskdue_t1_${dueMs}` } },
  });
  // Unrelated notification must survive.
  N.__presented.push({
    identifier: 'posted-2',
    content: { data: { dedupKey: 'fx_rent_2026-12-01' } },
  });

  await cancelTaskReminder({ id: 't1', name: 'Laundry', dueDate: new Date(dueMs).toISOString() });

  expect(N.__dismissed).toEqual(['posted-1']);
  expect(N.__scheduled).toHaveLength(0);
  expect(N.__presented.map((n: any) => n.identifier)).toEqual(['posted-2']);
});

it('dismisses by dedupKey and by identifier', async () => {
  N.__presented.push(
    { identifier: 'p1', content: { data: { dedupKey: 'routine_essential_r1_2026-12-06' } } },
    { identifier: 'p2', content: { data: { dedupKey: 'other' } } },
  );

  await dismissPresentedByDedupKey('routine_essential_r1_2026-12-06');
  expect(N.__dismissed).toEqual(['p1']);

  await dismissNotificationByIdentifier('p2');
  expect(N.__dismissed).toEqual(['p1', 'p2']);
  expect(N.__presented).toHaveLength(0);
});
