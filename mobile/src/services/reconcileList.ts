/**
 * reconcileById — cloud-wins list reconcile used by sync pulls.
 *
 * Cloud rows replace matching locals, new cloud rows are added, and
 * locals missing from the cloud are dropped (deleted on web) — EXCEPT
 * rows with a pending local op (`entity|id` in pendingIds), which keep
 * their local version until the queue flushes. Add-only merges silently
 * discarded web edits and resurrected web deletions via pushMissing.
 */
export function reconcileById<T extends { id: string }>(
  local: T[],
  cloud: T[],
  entity: string,
  pendingIds: Set<string>,
): T[] {
  const cloudById = new Map(cloud.map((c) => [c.id, c]));
  const localIds = new Set(local.map((i) => i.id));
  const out: T[] = [];
  for (const item of local) {
    if (pendingIds.has(`${entity}|${item.id}`)) {
      out.push(item);
    } else {
      const c = cloudById.get(item.id);
      if (c) out.push(c);
    }
  }
  for (const c of cloud) {
    if (!localIds.has(c.id) && !pendingIds.has(`${entity}|${c.id}`)) out.push(c);
  }
  return out;
}
