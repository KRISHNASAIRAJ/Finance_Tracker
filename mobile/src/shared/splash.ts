/**
 * Hide the native launch splash.
 *
 * Safe to call repeatedly (the native module ignores it once hidden) and it
 * never throws: a splash failure must never take the app down with it.
 */
export function hideNativeSplash(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('expo-splash-screen').hideAsync?.().catch(() => {});
  } catch (e) {
    __DEV__ && console.warn('[splash] suppressed error', e);
  }
}
