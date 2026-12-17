/**
 * emailCapture — pull bank emails captured by the Gmail edge functions into
 * the same review pipeline as SMS.
 *
 * The server stored only redacted plain text (an OTP mail is dropped there
 * before any insert), so the device parses it like any other message and the
 * usual review/apply/learning flow takes over. Rows are marked consumed once
 * handed to the store.
 */
import { supabase } from './supabaseClient';
import type { RawCardSms } from '../modules/finance/sms/cardSms';

export async function drainEmailCapture(userId: string): Promise<number> {
  const { data, error } = await supabase
    .from('email_capture')
    .select('id, sender, subject, body, received_at')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .order('received_at', { ascending: true })
    .limit(50);
  if (error || !data || data.length === 0) return 0;

  const messages: RawCardSms[] = data.map((r) => ({
    id: r.id as string,
    sender: (r.sender as string) || 'email',
    // The subject carries the alert type ("Transaction Alert from …"), so the
    // parser sees the same context a bank SMS would give it.
    body: [r.subject, r.body].filter((p) => typeof p === 'string' && p.length > 0).join('\n'),
    receivedAt: Date.parse(r.received_at as string) || Date.now(),
    source: 'email',
  }));

  // Lazy require: the finance store pulls the sync queue, which the SMS hook
  // also imports; a static import here would close that cycle.
  const { useFinanceStore } = require('../modules/finance/store');
  useFinanceStore.getState().ingestCapturedSms(messages, [], userId);

  await supabase
    .from('email_capture')
    .update({ status: 'consumed' })
    .in('id', data.map((r) => r.id as string));
  return data.length;
}
