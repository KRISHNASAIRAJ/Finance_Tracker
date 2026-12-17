/**
 * smsCloudLog — restore the applied-message ledger from the cloud.
 *
 * The ledger is what stops a message recovered after an APK update or a
 * reinstall from being deducted twice. It is pulled BEFORE the SMS inbox is
 * rescanned; the push side rides the normal sync queue (enqueueSmsCloudRow in
 * the finance store), so it works offline and retries.
 */
import { supabase } from './supabaseClient';

/** Identities of messages already applied or ignored in the cloud. */
export async function pullSmsLedger(userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('sms_capture_log')
      .select('identity')
      .eq('user_id', userId)
      .in('status', ['applied', 'ignored']);
    if (error || !data) return [];
    return data
      .map((r) => r.identity as string)
      .filter((v): v is string => typeof v === 'string' && v.length > 0);
  } catch {
    // Offline: the local ledger still protects this install.
    return [];
  }
}
