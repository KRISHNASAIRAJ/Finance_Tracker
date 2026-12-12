/**
 * Task notification actions — Mark as complete / Snooze 30 min.
 */
jest.mock('../notificationService', () => ({
  scheduleLocal: jest.fn(async () => {}),
  TASK_CATEGORY: 'task-reminder',
  TASK_ACTION_COMPLETE: 'task_complete',
  TASK_ACTION_SNOOZE: 'task_snooze_30',
}));

const mockToggle = jest.fn();
const mockTasks: { current: any[] } = { current: [] };
jest.mock('../../modules/tasks/store', () => ({
  useTasksStore: {
    getState: () => ({ tasks: mockTasks.current, toggleTaskCompleted: mockToggle }),
  },
}));

jest.mock('../supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    },
  },
}));

import { scheduleLocal, TASK_ACTION_COMPLETE, TASK_ACTION_SNOOZE } from '../notificationService';
import { handleTaskNotificationAction } from '../taskNotificationActions';

const mockSchedule = scheduleLocal as jest.Mock;

beforeEach(() => {
  mockToggle.mockClear();
  mockSchedule.mockClear();
  mockTasks.current = [
    { id: 't1', name: 'Laundry', description: '', completed: false },
    { id: 't2', name: 'Done chore', description: '', completed: true },
  ];
});

describe('handleTaskNotificationAction', () => {
  it('marks an open task complete with the signed-in user', async () => {
    expect(await handleTaskNotificationAction(TASK_ACTION_COMPLETE, { taskId: 't1' })).toBe(true);
    expect(mockToggle).toHaveBeenCalledWith('t1', 'u1');
  });

  it('never un-completes a task that is already done', async () => {
    expect(await handleTaskNotificationAction(TASK_ACTION_COMPLETE, { taskId: 't2' })).toBe(true);
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('re-arms the reminder 30 minutes later on snooze', async () => {
    const before = Date.now();
    expect(await handleTaskNotificationAction(TASK_ACTION_SNOOZE, { taskId: 't1' })).toBe(true);
    const [title, , when, channel, data, category] = mockSchedule.mock.calls[0];
    expect(title).toBe('Laundry');
    expect(channel).toBe('task_reminders');
    expect(category).toBe('task-reminder');
    expect(data.taskId).toBe('t1');
    const delta = new Date(when).getTime() - before;
    expect(delta).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000);
    expect(delta).toBeLessThan(31 * 60 * 1000);
  });

  it('ignores other actions and unknown tasks', async () => {
    expect(await handleTaskNotificationAction('default', { taskId: 't1' })).toBe(false);
    expect(await handleTaskNotificationAction(TASK_ACTION_COMPLETE, { taskId: 'nope' })).toBe(false);
    expect(mockToggle).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
  });
});
