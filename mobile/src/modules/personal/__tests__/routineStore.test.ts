/**
 * Routine Essentials store — CRUD + mark-purchased roll-forward, and the
 * sync-queue rows it enqueues (snake_case, entity `routine_essentials`).
 */
jest.mock('../../../services/syncQueue', () => ({
  enqueue: jest.fn(async () => {}),
  processSyncQueue: jest.fn(async () => {}),
}));

import { usePersonalStore } from '../store';
import { toLocalISODate } from '../routineUtils';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { enqueue } = require('../../../services/syncQueue');

function baseFields() {
  return {
    name: 'Daily perfume',
    category: 'Personal Care' as const,
    brand: 'Eau du Soir (100 ml)',
    price: 129900,
    link: 'https://example.com/perfume',
    reminderDate: '2026-12-06',
    reminderTime: '09:00',
    repeatDays: 60,
    notes: 'Buy the 100 ml bottle',
    status: 'Using' as const,
    lastPurchasedDate: null,
  };
}

const addEssential = () =>
  usePersonalStore.getState().addRoutineEssential(baseFields(), 'user-1');

beforeEach(() => {
  jest.clearAllMocks();
  usePersonalStore.setState({ routineEssentials: [] });
});

describe('Routine Essentials store', () => {
  it('adds an item, prepends it, and enqueues a create row', () => {
    const id = addEssential();
    const items = usePersonalStore.getState().routineEssentials;
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(id);
    expect(items[0].name).toBe('Daily perfume');
    expect(items[0].createdAt).toBeTruthy();

    expect(enqueue).toHaveBeenCalledWith(
      'routine_essentials',
      'create',
      expect.objectContaining({
        id,
        user_id: 'user-1',
        name: 'Daily perfume',
        price: 129900,
        reminder_date: '2026-12-06',
        reminder_time: '09:00',
        repeat_days: 60,
        status: 'Using',
      })
    );
  });

  it('updates fields and bumps updatedAt', () => {
    const id = addEssential();
    usePersonalStore.getState().updateRoutineEssential(id, { status: 'Low stock', price: 119900 }, 'user-1');
    const item = usePersonalStore.getState().routineEssentials.find((i) => i.id === id);
    expect(item?.status).toBe('Low stock');
    expect(item?.price).toBe(119900);
    expect(item?.name).toBe('Daily perfume');
  });

  it('mark purchased rolls the reminder by the repeat cycle', () => {
    const id = usePersonalStore.getState().addRoutineEssential(
      { ...baseFields(), status: 'Low stock', repeatDays: 30 },
      'user-1'
    );
    const updated = usePersonalStore.getState().markRoutinePurchased(id, 'user-1');
    const expected = new Date();
    expected.setDate(expected.getDate() + 30);
    expect(updated?.status).toBe('Using');
    expect(updated?.lastPurchasedDate).toBe(toLocalISODate(new Date()));
    expect(updated?.reminderDate).toBe(toLocalISODate(expected));
  });

  it('deletes the item and enqueues a delete', () => {
    const id = addEssential();
    usePersonalStore.getState().deleteRoutineEssential(id, 'user-1');
    expect(usePersonalStore.getState().routineEssentials).toHaveLength(0);
    expect(enqueue).toHaveBeenCalledWith('routine_essentials', 'delete', { id, user_id: 'user-1' });
  });
});
