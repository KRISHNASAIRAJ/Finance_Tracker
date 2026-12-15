/**
 * Pure helpers for the login key-morph animation — the mobile mirror of
 * web/src/components/auth/loginKey.ts. Dependency-free so the teeth and
 * minimum-display math can be unit tested without a RN runtime.
 */

/** Teeth on the meter key — one is cut per password character, capped here. */
export const KEY_TEETH = 6;

/** Minimum time the key stays on screen before "ready" (ms). */
export const MIN_MORPH_MS = 1700;

/** How many of the meter's teeth the password has cut so far. */
export function keyTeethFilled(passwordLength: number): number {
  if (!Number.isFinite(passwordLength) || passwordLength <= 0) return 0;
  return Math.min(Math.floor(passwordLength), KEY_TEETH);
}

/**
 * Milliseconds still owed on the minimum morph display once the sign-in
 * round-trip has answered. A slow network owes nothing — the key simply
 * held on "Processing…" until the answer arrived.
 */
export function remainingMorphMs(elapsedMs: number, minMs: number = MIN_MORPH_MS): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return minMs;
  return Math.max(0, minMs - elapsedMs);
}
