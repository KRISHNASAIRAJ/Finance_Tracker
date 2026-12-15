/**
 * pendingRegistry — synchronous in-memory set of entities with unsynced
 * local writes, keyed `entity|id` (or `entity|*` for id-less ops).
 *
 * WHY: cloud pulls snapshot `getPendingEntityIds()` from AsyncStorage
 * BEFORE their fetch, then merge ~1 RTT later. An edit made during that
 * fetch was invisible to the snapshot, so the merge overwrote the fresh
 * local row with the stale cloud row — then the push landed and the
 * realtime echo restored it: the visible new → old → new flip on every
 * edit. The registry is updated SYNCHRONOUSLY inside `enqueue()` (same
 * tick as the optimistic local write, before any async persist), and
 * `reconcileById` unions it at merge time, so any edit that landed
 * during the fetch is protected. Entries are removed only after the
 * network ack; failures stay registered (they are still pending).
 *
 * Separate module so both syncQueue and reconcileList can import it
 * without creating a cycle (syncQueue has no static imports by design).
 */

const registry = new Set<string>();

export function pendingKey(entity: string, id?: string | null): string {
  return id ? `${entity}|${id}` : `${entity}|*`;
}

export function registerPending(key: string): void {
  registry.add(key);
}

export function unregisterPending(key: string): void {
  registry.delete(key);
}

export function clearPendingRegistry(): void {
  registry.clear();
}

/** Snapshot copy of every currently-pending key. */
export function peekPending(): Set<string> {
  return new Set(registry);
}

/**
 * Merge-time re-check helper for pulls: union every key registered
 * since the caller's pre-fetch snapshot into their pending set.
 */
export function unionPeekPendingInto(target: Set<string>): void {
  registry.forEach((k) => target.add(k));
}

/** True when any pending key targets this entity (row-level or entity-wide). */
export function hasPendingForEntity(entity: string): boolean {
  const prefix = `${entity}|`;
  for (const k of registry) {
    if (k.startsWith(prefix)) return true;
  }
  return false;
}
