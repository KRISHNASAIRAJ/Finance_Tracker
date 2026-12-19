/**
 * Creating a task fires two scheduling paths back-to-back:
 *   addTask() -> syncTaskReminder() -> scheduleTaskReminder()
 *   AddEditTaskScreen -> scheduleAllReminders(true)
 * If the rebuild snapshots while the direct write is still in flight it misses
 * the alarm being armed and arms a second copy — two pings for one chore.
 */
jest.mock('expo-notifications', () => {
  const scheduled: any[] = [];
  let seq = 0;
  return {
    __scheduled: scheduled,
    __reset: () => { scheduled.length = 0; seq = 0; },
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
  usePersonalStore: { getState: () => ({ buyListItems: [], groceryItems: [] }) },
}));

import { scheduleAllReminders, scheduleTaskReminder } from '../notificationService';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const N: any = require('expo-notifications');

const TASK = { id: 'fi', name: 'Fi', description: 'Task due now' };

beforeEach(() => {
  N.__reset();
  jest.clearAllMocks();
  mockTasks.length = 0;
});

it('arms one alarm when a direct task write and a full rebuild start together', async () => {
  const dueMs = Date.now() + 60_000;
  const task = { ...TASK, dueDate: new Date(dueMs).toISOString() };
  mockTasks.push(task);

  // Exact order used by AddEditTaskScreen.handleSubmit: store CRUD first,
  // forced full rebuild immediately after, neither one awaited by the caller.
  const direct = scheduleTaskReminder(task);
  const rebuild = scheduleAllReminders(true);
  await Promise.all([direct, rebuild]);

  const key = `taskdue_fi_${dueMs}`;
  const taskAlarms = N.__scheduled.filter((n: any) => n.content.data.dedupKey === key);
  expect(taskAlarms).toHaveLength(1);
});

