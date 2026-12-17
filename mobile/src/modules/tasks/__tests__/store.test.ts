/**
 * Unit tests for the tasks store reminder wiring — completing a task must
 * cancel its due-time notification, while re-opening / adding / editing must
 * (re)schedule it. notificationService is mocked; the store talks to it via
 * lazy require so the circular import stays safe.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../../../services/notificationService', () => ({
  cancelTaskReminder: jest.fn().mockResolvedValue(undefined),
  scheduleTaskReminder: jest.fn().mockResolvedValue(undefined),
}));

function freshModules() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const store = require('../store').useTasksStore as typeof import('../store').useTasksStore;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const svc = require('../../../services/notificationService');
  return { store, svc };
}

const TASK_INPUT = {
  name: 'Pay electricity bill',
  description: 'BESCOM',
  priority: 'high' as const,
  dueDate: '2026-11-01T05:30:00.000Z',
  subtasks: [] as string[],
};

describe('Tasks Store — reminder wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const addSampleTask = (store: ReturnType<typeof freshModules>['store']) =>
    store.getState().addTask(TASK_INPUT, 'user-1');

  it('addTask schedules the due-time reminder', () => {
    const { store, svc } = freshModules();
    addSampleTask(store);
    const task = store.getState().tasks[0];
    expect(svc.scheduleTaskReminder).toHaveBeenCalledTimes(1);
    expect(svc.scheduleTaskReminder).toHaveBeenCalledWith(expect.objectContaining({ id: task.id }));
  });

  it('completing a task cancels its reminder; re-opening reschedules', () => {
    const { store, svc } = freshModules();
    addSampleTask(store);
    const id = store.getState().tasks[0].id;

    store.getState().toggleTaskCompleted(id, 'user-1');
    expect(svc.cancelTaskReminder).toHaveBeenCalledWith(id);
    expect(store.getState().tasks.find((t) => t.id === id)?.completed).toBe(true);

    store.getState().toggleTaskCompleted(id, 'user-1');
    expect(svc.scheduleTaskReminder).toHaveBeenCalledWith(
      expect.objectContaining({ id, completed: false })
    );
  });

  it('editing the due date reschedules an open task', () => {
    const { store, svc } = freshModules();
    addSampleTask(store);
    const id = store.getState().tasks[0].id;
    svc.scheduleTaskReminder.mockClear();

    store.getState().editTask(
      id,
      {
        name: TASK_INPUT.name,
        description: TASK_INPUT.description,
        priority: 'high',
        dueDate: '2026-11-02T05:30:00.000Z',
        subtasks: [],
        recurrence: 'none',
      },
      'user-1'
    );
    expect(svc.scheduleTaskReminder).toHaveBeenCalledWith(
      expect.objectContaining({ id, dueDate: '2026-11-02T05:30:00.000Z' })
    );
  });

  it('deleting a task cancels its reminder', () => {
    const { store, svc } = freshModules();
    addSampleTask(store);
    const id = store.getState().tasks[0].id;

    store.getState().deleteTask(id, 'user-1');
    expect(svc.cancelTaskReminder).toHaveBeenCalledWith(id);
  });

  it('completing a recurring task cancels it and schedules the next occurrence', () => {
    const { store, svc } = freshModules();
    store.getState().addTask({ ...TASK_INPUT, recurrence: 'daily' }, 'user-1');
    const original = store.getState().tasks[0];
    svc.scheduleTaskReminder.mockClear();

    store.getState().toggleTaskCompleted(original.id, 'user-1');
    expect(svc.cancelTaskReminder).toHaveBeenCalledWith(original.id);
    expect(svc.scheduleTaskReminder).toHaveBeenCalledTimes(1);
    const next = svc.scheduleTaskReminder.mock.calls[0][0];
    expect(next.id).not.toBe(original.id);
    expect(new Date(next.dueDate).getTime()).toBeGreaterThan(new Date(original.dueDate).getTime());
  });

  it('re-completing a recurring task does not spawn a second next occurrence', () => {
    const { store } = freshModules();
    store.getState().addTask({ ...TASK_INPUT, recurrence: 'daily' }, 'user-1');
    const original = store.getState().tasks[0];

    store.getState().toggleTaskCompleted(original.id, 'user-1'); // complete → spawn
    store.getState().toggleTaskCompleted(original.id, 'user-1'); // uncomplete
    store.getState().toggleTaskCompleted(original.id, 'user-1'); // complete again

    const openNext = store
      .getState()
      .tasks.filter((t) => t.id !== original.id && !t.completed && t.recurrence === 'daily');
    expect(openNext).toHaveLength(1);
    // Deterministic id — identical to web's recurringInstanceId formula.
    expect(openNext[0].id).toBe(`rec_${original.id}_${openNext[0].dueDate.slice(0, 10)}`);
  });
});

describe('recurring occurrence helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('recurringInstanceId matches the web formula', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { recurringInstanceId } = require('../store');
    expect(recurringInstanceId('abc123', '2027-01-05T05:30:00.000Z')).toBe('rec_abc123_2027-01-05');
  });

  it('dedupeRecurringOccurrences keeps the deterministic row among legacy duplicates', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { dedupeRecurringOccurrences } = require('../store');
    const base = {
      name: 'Water plants',
      description: '',
      priority: 'medium' as const,
      dueDate: '2026-12-14T09:00:00.000Z',
      completed: false,
      completedAt: null,
      subtasks: [],
      recurrence: 'daily' as const,
    };
    const legacyA = { ...base, id: 'x1' };
    const legacyB = { ...base, id: 'x2' };
    const det = { ...base, id: 'rec_src_2026-12-14' };
    const other = { ...base, id: 'other', name: 'Different task' };
    const done = { ...base, id: 'done1', completed: true };
    const { tasks, droppedIds } = dedupeRecurringOccurrences([legacyA, det, legacyB, other, done]);
    expect(tasks.map((t: { id: string }) => t.id)).toEqual(['rec_src_2026-12-14', 'other', 'done1']);
    expect(droppedIds.sort()).toEqual(['x1', 'x2']);
  });

  it('collapses open copies of one recurring series across days', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { dedupeRecurringOccurrences } = require('../store');
    const spy = jest
      .spyOn(Date, 'now')
      .mockReturnValue(new Date('2026-12-17T10:00:00.000Z').getTime());
    const base = {
      name: 'Lunch box washing',
      description: '',
      priority: 'medium' as const,
      completed: false,
      completedAt: null,
      subtasks: [],
      recurrence: 'daily' as const,
    };
    const old = { ...base, id: 'old', dueDate: '2026-12-10T09:00:00.000Z' };
    const current = { ...base, id: 'current', dueDate: '2026-12-17T09:00:00.000Z' };
    const next = { ...base, id: 'next', dueDate: '2026-12-18T09:00:00.000Z' };
    const { tasks, droppedIds } = dedupeRecurringOccurrences([old, current, next]);
    // The current/next occurrence survives; the stale copies go.
    expect(tasks.map((t: { id: string }) => t.id)).toEqual(['next']);
    expect(droppedIds.sort()).toEqual(['current', 'old']);
    spy.mockRestore();
  });
});

describe('cloud merge helpers', () => {
  const base = {
    name: 'Lunch box washing',
    description: '',
    priority: 'medium' as const,
    dueDate: '2026-12-16T09:00:00.000Z',
    completed: false,
    completedAt: null,
    subtasks: [],
    recurrence: 'daily' as const,
  };

  it('dedupeTasksById keeps the first copy of a repeated row', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { dedupeTasksById } = require('../store');
    const a = { ...base, id: 'a' };
    const b = { ...base, id: 'b', name: 'Other' };
    const out = dedupeTasksById([a, b, { ...a }]);
    expect(out.map((t: { id: string }) => t.id)).toEqual(['a', 'b']);
  });

  it('initial merge keeps local rows and adds unknown cloud rows once', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { mergeInitialCloudTasks } = require('../store');
    const localA = { ...base, id: 'a' };
    const localOnly = { ...base, id: 'local-only', name: 'Offline task' };
    const cloudA = { ...base, id: 'a', name: 'Lunch box washing (cloud edit)' };
    const cloudB = { ...base, id: 'b' };
    const merged = mergeInitialCloudTasks([localA, localOnly], [cloudA, cloudB, cloudB], new Set());
    // Local version wins for a known id; local-only rows are never dropped.
    expect(merged.map((t: { id: string }) => t.id)).toEqual(['a', 'local-only', 'b']);
    expect(merged[0].name).toBe('Lunch box washing');
  });

  it('initial merge skips cloud rows with a pending local op', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { mergeInitialCloudTasks } = require('../store');
    const merged = mergeInitialCloudTasks([], [{ ...base, id: 'deleted' }, { ...base, id: 'fresh' }], new Set(['tasks|deleted']));
    expect(merged.map((t: { id: string }) => t.id)).toEqual(['fresh']);
  });
});
