/**
 * reconcileById — cloud-wins list reconcile used by sync pulls.
 *
 * Cloud rows replace matching locals, new cloud rows are added, and
 * locals missing from the cloud are dropped (deleted on web) — EXCEPT
 * rows with a pending local op (`entity|id` in pendingIds), which keep
 * their local version until the queue flushes. Add-only merges silently
 * discarded web edits and resurrected web deletions via pushMissing.
 *
 * Flicker guard: when a cloud row is deep-equal to the local row, the
 * LOCAL object reference is kept, and when the whole merge would produce
 * the same list the local array itself is returned. Callers can then
 * skip `setState` entirely (`merged !== local`), so a routine cloud
 * fetch that changed nothing causes zero repaints instead of replacing
 * every row object and rebuilding every screen.
 *
 * Merge-time pending re-check: callers snapshot `pendingIds` before
 * their fetch, so edits landing DURING the fetch are missing from it.
 * The synchronous pending registry (updated in the same tick as the
 * local write) is unioned here, at merge time — an edit made any time
 * before this merge keeps its local row. Mutating the caller's set is
 * deliberate: later merges in the same pull reuse the fresher union.
 */

import { peekPending } from './pendingRegistry';

/** JSON.stringify with sorted object keys — key order never matters. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? '';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  const parts = keys.map(
    (k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`,
  );
  return `{${parts.join(',')}}`;
}

/** Deep equality for plain store rows (key order-insensitive). */
export function stableEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return stableStringify(a) === stableStringify(b);
}

/** True when both lists hold source-equal rows in the same order. */
export function listsEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!stableEqual(a[i], b[i])) return false;
  }
  return true;
}

export function reconcileById<T extends { id: string }>(
  local: T[],
  cloud: T[],
  entity: string,
  pendingIds: Set<string>,
): T[] {
  // Union edits registered since the caller's pre-fetch snapshot.
  const prefix = `${entity}|`;
  let entityWidePending = pendingIds.has(`${entity}|*`);
  for (const k of peekPending()) {
    if (k.startsWith(prefix)) {
      pendingIds.add(k);
      if (k === `${entity}|*`) entityWidePending = true;
    }
  }
  // An id-less pending op for this entity (user_settings-style) can't be
  // attributed to rows — keep the whole local list untouched this pull.
  if (entityWidePending) return local;
  const cloudById = new Map(cloud.map((c) => [c.id, c]));
  const localIds = new Set(local.map((i) => i.id));
  const out: T[] = [];
  for (const item of local) {
    if (pendingIds.has(`${entity}|${item.id}`)) {
      out.push(item);
    } else {
      const c = cloudById.get(item.id);
      if (c) out.push(stableEqual(c, item) ? item : c);
    }
  }
  for (const c of cloud) {
    if (!localIds.has(c.id) && !pendingIds.has(`${entity}|${c.id}`)) out.push(c);
  }
  // Nothing changed → hand back the caller's own array so the caller can
  // skip setState (same reference) and no subscriber repaints.
  if (out.length === local.length && out.every((item, i) => item === local[i])) return local;
  return out;
}

/**
 * Swap every item in `next` that is deep-equal to the local row with the
 * same id for the LOCAL object reference. Returns `local` itself when
 * nothing effectively changed — the signal for callers to skip setState
 * (and therefore skip repainting every subscriber) entirely.
 */
export function reuseLocalRefs<T extends { id: string }>(local: T[], next: T[]): T[] {
  const localById = new Map(local.map((item) => [item.id, item]));
  const out = next.map((item) => {
    const l = localById.get(item.id);
    return l && stableEqual(l, item) ? l : item;
  });
  if (out.length === local.length && out.every((item, i) => item === local[i])) return local;
  return out;
}

type HydratableStore = {
  persist?: {
    hasHydrated?: () => boolean;
    onFinishHydration?: (cb: () => void) => () => void;
  };
};

/**
 * Resolves once a persisted Zustand store has finished rehydrating from
 * AsyncStorage (immediately when it already has, or after a 2.5s cap so a
 * broken store can never stall a pull). Pulls must await this before
 * their first merge: merging cloud data first and THEN letting a slow
 * hydration overwrite it with the persisted snapshot made screens flash
 * cloud data → stale data → cloud data again.
 */
export function waitForHydration(store: HydratableStore): Promise<void> {
  const persist = store?.persist;
  const hasHydrated = persist?.hasHydrated;
  const onFinishHydration = persist?.onFinishHydration;
  if (!hasHydrated || hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const cleanup: { unsub?: () => void; timer?: ReturnType<typeof setTimeout> } = {};
    const finish = () => {
      if (done) return;
      done = true;
      cleanup.unsub?.();
      if (cleanup.timer) clearTimeout(cleanup.timer);
      resolve();
    };
    cleanup.unsub = onFinishHydration?.(finish);
    cleanup.timer = setTimeout(finish, 2500);
    if (hasHydrated()) finish();
  });
}
