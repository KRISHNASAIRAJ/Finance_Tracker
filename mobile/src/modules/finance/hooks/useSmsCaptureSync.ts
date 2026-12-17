/**
 * useSmsCaptureSync — drains the native SMS spool and the cloud email queue
 * into the finance store.
 *
 * Runs once on mount and every time the app returns to the foreground, so a
 * message captured while the app was closed is applied as soon as it opens.
 * The native layer does the SMS privacy scrubbing; the Gmail functions do the
 * email equivalent server-side. This hook only moves data.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '../../../services/AuthProvider';
import { drainSmsCapture, isSmsCaptureSupported, scanSmsInbox } from '../../../services/smsCapture';
import { drainEmailCapture } from '../../../services/emailCapture';
import { pullSmsLedger } from '../../../services/smsCloudLog';
import { useFinanceStore } from '../store';

export function useSmsCaptureSync(): void {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;

    const drain = async () => {
      try {
        // Restore what was already applied (possibly before a reinstall)
        // BEFORE rescanning the inbox, so a recovered message can never be
        // deducted a second time.
        const identities = await pullSmsLedger(userId);
        if (!cancelled && identities.length > 0) {
          useFinanceStore.getState().mergeSmsLedger(identities);
        }
        if (isSmsCaptureSupported()) {
          // Pick up anything the receiver never saw (force-stop, OEM kill),
          // then take the spool.
          await scanSmsInbox();
          const { events, otpAnswers } = await drainSmsCapture();
          if (!cancelled && (events.length > 0 || otpAnswers.length > 0)) {
            useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, userId);
          }
        }
        // Bank email captured in the cloud (Gmail) while the app was away.
        await drainEmailCapture(userId);
      } catch (e) {
        if (__DEV__) console.warn('[capture] drain failed', e);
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
