/**
 * executeIntent — registry actions write through the real stores
 * (offline-first + sync queue mocked), produce summaries/views, support
 * undo, and ask for disambiguation instead of guessing.
 */
jest.mock('../../syncQueue', () => ({
  enqueue: jest.fn(async () => {}),
  processSyncQueue: jest.fn(async () => {}),
}));
jest.mock('../../notificationService', () => ({
  scheduleAllReminders: jest.fn(async () => {}),
  cancelNotificationByDedupKey: jest.fn(async () => {}),
  dismissPresentedByDedupKey: jest.fn(async () => {}),
}));

import { executeIntent } from '../intentRegistry';
import { useTasksStore } from '../../../modules/tasks/store';
import { useFinanceStore } from '../../../modules/finance/store';

const CTX = { userId: 'user-1' };

beforeEach(() => {
  jest.clearAllMocks();
  useTasksStore.setState({ tasks: [] });
  useFinanceStore.setState({ transactions: [], accounts: [], cards: [] });
});

describe('task.add', () => {
  it('creates the task and undo removes it', async () => {
    const result = await executeIntent(
      'task.add',
      {
        title: 'Wash clothes',
        dueDateTime: '2026-12-06T18:00:00.000Z',
        priority: 'medium',
        recurrence: 'none',
      },
      CTX,
    );
    expect(result.status).toBe('done');
    if (result.status !== 'done') return;
    expect(result.summary).toContain('Wash clothes');
    expect(result.view).toEqual({ kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' });

    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0].name).toBe('Wash clothes');

    await result.undo?.();
    expect(useTasksStore.getState().tasks).toHaveLength(0);
  });
});

describe('finance.addExpense', () => {
  it('stores paise with a default card payment mode and undoes cleanly', async () => {
    const result = await executeIntent(
      'finance.addExpense',
      { amountRupees: 500, name: 'DMart grocery', category: 'Grocery', paymentMode: 'card' },
      CTX,
    );
    expect(result.status).toBe('done');
    const txs = useFinanceStore.getState().transactions;
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(50000);
    expect(txs[0].category).toBe('Grocery');
    expect(txs[0].paymentMode).toBe('card:Card');

    if (result.status === 'done') await result.undo?.();
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
  });
});

describe('task.complete disambiguation', () => {
  it('asks which task when two match, then completes the picked one', async () => {
    useTasksStore.getState().addTask(
      { name: 'Laundry', description: '', priority: 'medium', dueDate: '2026-12-06T10:00:00.000Z', subtasks: [] },
      'user-1',
    );
    useTasksStore.getState().addTask(
      { name: 'Laundry', description: '', priority: 'medium', dueDate: '2026-12-07T10:00:00.000Z', subtasks: [] },
      'user-1',
    );

    const first = await executeIntent('task.complete', { targetName: 'Laundry' }, CTX);
    expect(first.status).toBe('ambiguous');
    if (first.status !== 'ambiguous') return;
    expect(first.idField).toBe('taskId');
    expect(first.candidates).toHaveLength(2);

    const pickedId = first.candidates[0].id;
    const second = await executeIntent('task.complete', { taskId: pickedId }, CTX);
    expect(second.status).toBe('done');
    const done = useTasksStore.getState().tasks.find((t) => t.id === pickedId);
    expect(done?.completed).toBe(true);
  });

  it('reports not-found instead of guessing', async () => {
    const result = await executeIntent('task.complete', { targetName: 'Nonexistent thing' }, CTX);
    expect(result.status).toBe('error');
  });
});
