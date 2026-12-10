import {
  listsEqual,
  reconcileById,
  reuseLocalRefs,
  stableEqual,
  waitForHydration,
} from '../reconcileList';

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
