/**
 * useSmsCaptureSync — drains the native SMS spool into the finance store.
 *
 * Runs once on mount and every time the app returns to the foreground, so a
 * message captured while the app was closed is applied as soon as it opens.
 * The native layer does the privacy scrubbing; this hook only moves data.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '../../../services/AuthProvider';
import { drainSmsCapture, isSmsCaptureSupported, scanSmsInbox } from '../../../services/smsCapture';
import { useFinanceStore } from '../store';

export function useSmsCaptureSync(): void {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!isSmsCaptureSupported()) return undefined;
    let cancelled = false;

    const drain = async () => {
      try {
        // Pick up anything the receiver never saw (force-stop, OEM kill),
        // then take the spool.
        await scanSmsInbox();
        const { events, otpAnswers } = await drainSmsCapture();
        if (cancelled || (events.length === 0 && otpAnswers.length === 0)) return;
        useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, userId);
      } catch (e) {
        if (__DEV__) console.warn('[smsCapture] drain failed', e);
      }
    };

    drain();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') drain();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [userId]);
}
