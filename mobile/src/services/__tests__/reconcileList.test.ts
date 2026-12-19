import {
  listsEqual,
  reconcileById,
  reuseLocalRefs,
  stableEqual,
  waitForHydration,
} from '../reconcileList';
import {
  clearPendingRegistry,
  registerPending,
  unregisterPending,
} from '../pendingRegistry';

type Row = { id: string; name: string; amount: number };

describe('reconcileById flicker guards', () => {
  it('returns the local array itself when cloud matches local', () => {
    const local: Row[] = [
      { id: '1', name: 'A', amount: 10 },
      { id: '2', name: 'B', amount: 20 },
    ];
    const cloud: Row[] = local.map((r) => ({ ...r }));
    expect(reconcileById(local, cloud, 't', new Set())).toBe(local);
  });

  it('keeps local refs for unchanged rows when another row changed', () => {
    const local: Row[] = [
      { id: '1', name: 'A', amount: 10 },
      { id: '2', name: 'B', amount: 20 },
    ];
    const cloud: Row[] = [
      { id: '1', name: 'A', amount: 10 },
      { id: '2', name: 'B', amount: 99 },
    ];
    const merged = reconcileById(local, cloud, 't', new Set());
    expect(merged).not.toBe(local);
    expect(merged[0]).toBe(local[0]);
    expect(merged[1].amount).toBe(99);
  });

  it('keeps pending local rows even when the cloud copy differs', () => {
    const local: Row[] = [{ id: '1', name: 'Local', amount: 1 }];
    const cloud: Row[] = [{ id: '1', name: 'Cloud', amount: 2 }];
    const merged = reconcileById(local, cloud, 't', new Set(['t|1']));
    expect(merged[0]).toBe(local[0]);
  });

  it('protects rows registered AFTER the caller snapshot (edit during fetch)', () => {
    // The user's edit-flip repro: pull snapshots pendingIds (empty),
    // fetch starts, user edits the row (registered synchronously in
    // the pending registry as enqueue() fires), merge must keep the
    // local row even though the snapshot never saw the op.
    clearPendingRegistry();
    const local: Row[] = [{ id: '1', name: 'Edited', amount: 5 }];
    const cloud: Row[] = [{ id: '1', name: 'Stale', amount: 1 }];
    const snapshot = new Set<string>();
    registerPending('t|1');
    const merged = reconcileById(local, cloud, 't', snapshot);
    expect(merged[0]).toBe(local[0]);
    // The union is written back into the caller's set for later merges.
    expect(snapshot.has('t|1')).toBe(true);
    unregisterPending('t|1');
    clearPendingRegistry();
  });

  it('entity-wide pending (id-less op) leaves the whole list untouched', () => {
    clearPendingRegistry();
    const local: Row[] = [{ id: '1', name: 'A', amount: 10 }];
    const cloud: Row[] = [{ id: '1', name: 'B', amount: 99 }];
    registerPending('t|*');
    expect(reconcileById(local, cloud, 't', new Set())).toBe(local);
    clearPendingRegistry();
  });

  it('drops cloud-missing locals (deleted elsewhere) unless pending', () => {
    const local: Row[] = [
      { id: '1', name: 'A', amount: 10 },
      { id: '2', name: 'B', amount: 20 },
    ];
    const cloud: Row[] = [{ id: '1', name: 'A', amount: 10 }];
    const merged = reconcileById(local, cloud, 't', new Set());
    expect(merged.map((r) => r.id)).toEqual(['1']);
  });
});

describe('reuseLocalRefs / listsEqual / stableEqual', () => {
  it('returns local when every row is equal', () => {
    const local: Row[] = [{ id: '1', name: 'A', amount: 1 }];
    expect(reuseLocalRefs(local, [{ ...local[0] }])).toBe(local);
  });

  it('stableEqual ignores key order and undefined fields', () => {
    expect(stableEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(stableEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(stableEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('listsEqual is order-sensitive for rows', () => {
    const a: Row[] = [{ id: '1', name: 'A', amount: 1 }];
    const b: Row[] = [{ id: '1', name: 'A', amount: 1 }];
    expect(listsEqual(a, b)).toBe(true);
    expect(listsEqual(a, [])).toBe(false);
  });
});

describe('waitForHydration', () => {
  it('resolves immediately for a non-persisted store', async () => {
    await expect(waitForHydration({})).resolves.toBeUndefined();
  });

  it('resolves immediately when already hydrated', async () => {
    const store = { persist: { hasHydrated: () => true } };
    await expect(waitForHydration(store)).resolves.toBeUndefined();
  });

  it('resolves when hydration finishes later', async () => {
    let cb: (() => void) | undefined;
    let hydrated = false;
    const store = {
      persist: {
        hasHydrated: () => hydrated,
        onFinishHydration: (fn: () => void) => {
          cb = fn;
          return () => {};
        },
      },
    };
    const pending = waitForHydration(store);
    hydrated = true;
    cb?.();
    await expect(pending).resolves.toBeUndefined();
  });
});
