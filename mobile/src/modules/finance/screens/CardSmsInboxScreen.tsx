/**
 * CardSmsInboxScreen — the review queue for auto-captured bank/card SMS.
 *
 * Messages are captured natively, scrubbed of OTP/CVV/PIN/full card number
 * and parsed in the finance store. Confident ones apply themselves; the rest
 * wait here for one tap. An OTP with no following transaction alert becomes
 * a "did the payment go through?" question.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Modal } from '../../../shared/components/KeyboardModal';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Card, PressScale, Rise, Screen } from '../../../shared/components/meridian';
import { useAuth } from '../../../services/AuthProvider';
import {
  clearSmsCaptureNotifications,
  drainSmsCapture,
  getSmsCaptureStatus,
  isSmsCaptureSupported,
  openNotificationAccessSettings,
  requestSmsPermission,
  type SmsCaptureStatus,
} from '../../../services/smsCapture';
import { OTP_ASK_AFTER_MS } from '../sms/otpFollowUp';
import { entryTitle, formatPaise, formatWhen, kindColor, kindIcon } from '../sms/smsPresentation';
import { SmsHistoryRow } from '../sms/SmsHistoryRow';
import SmsReviewSheet from '../sms/SmsReviewSheet';
import GmailConnectCard from '../sms/GmailConnectCard';
import { useFinanceStore, type SmsInboxEntry } from '../store';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { styles } from './CardSmsInboxScreen.styles';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'CardSmsInbox'>;

const EMPTY_STATUS: SmsCaptureStatus = {
  smsPermission: false,
  notificationAccess: false,
  spooled: 0,
  pendingOtps: 0,
};

/**
 * A confirmed message must not keep nagging: whenever nothing is left waiting
 * for review, every capture notice is cancelled - including one posted by a
 * duplicate voice of a payment that was already reviewed.
 */
function clearCaptureNoticesIfResolved(): void {
  const waiting = useFinanceStore
    .getState()
    .smsInbox.some((e) => e.status === 'pending' || e.status === 'needs_review');
  if (!waiting) clearSmsCaptureNotifications();
}

export default function CardSmsInboxScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<FinanceStackParamList, 'CardSmsInbox'>>();
  const entryId = route.params?.entryId;
  const { user } = useAuth();
  const smsInbox = useFinanceStore((s) => s.smsInbox);
  const otpQuestions = useFinanceStore((s) => s.otpQuestions);
  const undoSmsEntry = useFinanceStore((s) => s.undoSmsEntry);
  const answerOtpQuestion = useFinanceStore((s) => s.answerOtpQuestion);

  const supported = isSmsCaptureSupported();
  const [status, setStatus] = useState<SmsCaptureStatus>(EMPTY_STATUS);
  const [selected, setSelected] = useState<SmsInboxEntry | null>(null);
  const [now, setNow] = useState(Date.now());
  /** Access popup (SMS / notification permission) behind the gear icon. */
  const [showAccess, setShowAccess] = useState(false);
  /** Last manual SMS sync in this session (the Gmail row tracks its own). */
  const [smsSyncedAt, setSmsSyncedAt] = useState<number | null>(null);
  const [syncingSms, setSyncingSms] = useState(false);

  // A notification tap carries the entry id: open that review row as soon as
  // the drained capture lands in the inbox (cold start included).
  const openedEntry = useRef<string | null>(null);
  const [drained, setDrained] = useState(false);
  useEffect(() => {
    if (!entryId || openedEntry.current === entryId) return;
    const entry = smsInbox.find(
      (e) => e.id === entryId || e.parsed.id === entryId || e.mergedIds?.includes(entryId),
    );
    // Only undecided captures open; an already applied/ignored row must not
    // come back as "to review" after a remount keeps the deep-link param.
    if (entry && (entry.status === 'pending' || entry.status === 'needs_review')) {
      openedEntry.current = entryId;
      setSelected(entry);
      return;
    }
    if (entry) {
      openedEntry.current = entryId;
      return;
    }
    // The tapped message may have been merged into a sibling copy (bank +
    // issuer + BBPS) or capped out of the inbox: never leave the user on a
    // dead screen. After the drain, fall back to the newest entry waiting
    // for review.
    if (drained) {
      openedEntry.current = entryId;
      const fallback = smsInbox.find(
        (e) => e.status === 'pending' || e.status === 'needs_review',
      );
      if (fallback) setSelected(fallback);
    }
  }, [entryId, smsInbox, drained]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const { events, otpAnswers } = await drainSmsCapture();
        if (events.length > 0 || otpAnswers.length > 0) {
          useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, user?.id);
        }
        const next = await getSmsCaptureStatus();
        if (alive) setStatus(next);
        if (alive) setDrained(true);
        // Nothing left waiting → the capture notices have nothing to say
        // (reviewed in the app, with or without tapping them).
        clearCaptureNoticesIfResolved();
      })().catch(() => {});
      const tick = setInterval(() => setNow(Date.now()), 30_000);
      return () => { alive = false; clearInterval(tick); };
    }, [user?.id]),
  );

  // Granting notification access happens in a system screen, so the app is
  // never "focused" again when it returns: refresh on foreground instead.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      getSmsCaptureStatus().then(setStatus).catch(() => {});
      drainSmsCapture()
        .then(({ events, otpAnswers }) => {
          if (events.length > 0 || otpAnswers.length > 0) {
            useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, user?.id);
          }
          setDrained(true);
          clearCaptureNoticesIfResolved();
        })
        .catch(() => {});
    });
    return () => sub.remove();
  }, [user?.id]);

  const review = useMemo(
    () => [...smsInbox]
      .reverse()
      .filter((e) => e.parsed.kind !== 'otp' && (e.status === 'pending' || e.status === 'needs_review')),
    [smsInbox],
  );
  const history = useMemo(
    () => [...smsInbox]
      .reverse()
      .filter((e) => e.parsed.kind !== 'otp' && (e.status === 'applied' || e.status === 'ignored')),
    [smsInbox],
  );
  // History is split (applied / ignored), three each, the rest behind View all.
  const appliedHistory = useMemo(() => history.filter((e) => e.status === 'applied'), [history]);
  const ignoredHistory = useMemo(() => history.filter((e) => e.status === 'ignored'), [history]);
  const questions = useMemo(
    () => otpQuestions
      .filter((q) => q.status === 'open' || q.status === 'answered')
      .sort((a, b) => b.at - a.at),
    [otpQuestions],
  );

  const grantSms = async () => {
    const granted = await requestSmsPermission();
    setStatus(await getSmsCaptureStatus());
    if (!granted) {
      alert(
        'SMS permission was not granted. If the toggle is greyed out, allow restricted settings first: Settings → Apps → Meridian → ⋮ → Allow restricted settings.',
      );
    }
  };

  /** Manual SMS sync: drain the native spool into the review inbox now. */
  const syncSms = async () => {
    if (syncingSms) return;
    setSyncingSms(true);
    try {
      const { events, otpAnswers } = await drainSmsCapture();
      if (events.length > 0 || otpAnswers.length > 0) {
        useFinanceStore.getState().ingestCapturedSms(events, otpAnswers, user?.id);
      }
      clearCaptureNoticesIfResolved();
      setStatus(await getSmsCaptureStatus());
      setSmsSyncedAt(Date.now());
    } catch {
      /* offline / native unavailable: the launch scan retries */
    } finally {
      setSyncingSms(false);
    }
  };

  return (
    <Screen bottomInset={40}>
      <Rise index={0}>
        <View style={styles.appBar}>
          <PressScale accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} scale={0.9} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={19} color={mc.text} />
          </PressScale>
          <Text style={styles.logoText}>Auto-capture</Text>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Capture settings"
            onPress={() => setShowAccess(true)}
            scale={0.9}
            style={styles.iconButton}
          >
            <Ionicons name="settings-outline" size={19} color={mc.text} />
          </PressScale>
        </View>
      </Rise>

      <Rise index={1}>
        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{review.length}</Text>
              <Text style={styles.summaryLabel}>TO REVIEW</Text>
            </View>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{questions.filter((q) => q.status === 'open').length}</Text>
              <Text style={styles.summaryLabel}>OTP CHECKS</Text>
            </View>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryValue}>{smsInbox.filter((e) => e.status === 'applied').length}</Text>
              <Text style={styles.summaryLabel}>APPLIED</Text>
            </View>
          </View>
        </Card>
      </Rise>

      {!supported ? (
        <Rise index={2}>
          <Card>
            <Text style={styles.emptyText}>
              Bank SMS capture runs on Android. On other platforms use statement import.
            </Text>
          </Card>
        </Rise>
      ) : null}

      {questions.length > 0 && (
        <Rise index={3}>
          <Text style={styles.sectionTitle}>Confirm payments</Text>
          {questions.map((q) => {
            const askable = q.status === 'answered' || now - q.at >= OTP_ASK_AFTER_MS;
            return (
              <Card key={q.id} tone="amber" style={styles.otpCard}>
                <View style={styles.otpHeader}>
                  <Ionicons name="key-outline" size={15} color={mc.amber} />
                  <Text style={styles.otpTitle} numberOfLines={1}>
                    {q.issuer ?? 'Card'}{q.cardLast4 ? ` •••• ${q.cardLast4}` : ''}
                  </Text>
                  <Text style={styles.otpTime}>{formatWhen(q.at)}</Text>
                </View>
                {q.status === 'answered' ? (
                  <Text style={styles.otpSub}>
                    Payment confirmed. Tap the new row below to enter its amount.
                  </Text>
                ) : askable ? (
                  <>
                    <Text style={styles.otpSub}>
                      An OTP was used but no payment message arrived. Did the payment go through?
                    </Text>
                    <View style={styles.otpButtons}>
                      <PressScale style={styles.otpYes} onPress={() => answerOtpQuestion(q.id, 'yes')}>
                        <Text style={styles.otpYesText}>Yes, it went through</Text>
                      </PressScale>
                      <PressScale style={styles.otpNo} onPress={() => answerOtpQuestion(q.id, 'no')}>
                        <Text style={styles.otpNoText}>No, it failed</Text>
                      </PressScale>
                    </View>
                  </>
                ) : (
                  <Text style={styles.otpSub}>OTP seen. Waiting for the card's transaction alert…</Text>
                )}
              </Card>
            );
          })}
        </Rise>
      )}

      <Rise index={4}>
        <Text style={styles.sectionTitle}>To review</Text>
        {review.length === 0 ? (
          <Card>
            <Text style={styles.emptyText}>Nothing waiting. New bank messages appear here.</Text>
          </Card>
        ) : (
          review.map((entry) => (
            <PressScale key={entry.id} onPress={() => setSelected(entry)} scale={0.99} style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: `${kindColor(entry)}1A` }]}>
                <Ionicons name={kindIcon(entry)} size={17} color={kindColor(entry)} />
              </View>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {entryTitle(entry)}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {[
                    entry.parsed.accountLast4
                      ? `A/c •••• ${entry.parsed.accountLast4}`
                      : entry.parsed.cardLast4
                        ? `•••• ${entry.parsed.cardLast4}`
                        : null,
                    formatWhen(entry.parsed.receivedAt),
                    entry.note ?? null,
                  ].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={styles.rowRight}>
                {entry.parsed.kind === 'balance'
                  ? entry.parsed.availableBalancePaise != null && (
                      <Text style={styles.rowAmount}>{formatPaise(entry.parsed.availableBalancePaise)}</Text>
                    )
                  : entry.parsed.amountPaise != null && (
                      <Text style={styles.rowAmount}>{formatPaise(entry.parsed.amountPaise)}</Text>
                    )}
                <Text style={styles.rowStatus}>
                  {entry.parsed.kind === 'balance'
                    ? 'Balance'
                    : entry.status === 'needs_review'
                      ? 'Needs details'
                      : 'Confirm'}
                </Text>
              </View>
            </PressScale>
          ))
        )}
      </Rise>

      {history.length > 0 && (
        <Rise index={5}>
          <Text style={styles.sectionTitle}>History</Text>
          {([
            ['Applied', appliedHistory],
            ['Ignored', ignoredHistory],
          ] as Array<[string, SmsInboxEntry[]]>).map(([label, list]) =>
            list.length === 0 ? null : (
              <View key={label}>
                <Text style={styles.historyGroupLabel}>{label}</Text>
                {list.slice(0, 3).map((entry) => (
                  <SmsHistoryRow
                    key={entry.id}
                    entry={entry}
                    onUndo={() => undoSmsEntry(entry.id, user?.id)}
                    // Tapping the row opens the editor. Nothing is undone or
                    // reopened until the sheet actually applies a change.
                    onEdit={() => setSelected(entry)}
                  />
                ))}
                {list.length > 3 ? (
                  <PressScale
                    onPress={() => navigation.navigate('SmsHistory')}
                    accessibilityLabel={`View all ${label.toLowerCase()}`}
                    style={styles.viewAllHistory}
                  >
                    <Text style={styles.viewAllHistoryText}>View all {label.toLowerCase()}</Text>
                  </PressScale>
                ) : null}
              </View>
            ),
          )}
        </Rise>
      )}

      {/* Sources at the bottom: Gmail and the SMS inbox sync in parallel. */}
      <Rise index={6}>
        <Text style={styles.sectionTitle}>Sources</Text>
        <GmailConnectCard />
        <Card pad={false} style={styles.sourceCard}>
          <View style={styles.permRow}>
            <Ionicons name="chatbox-outline" size={17} color={mc.sky} />
            <View style={styles.sourceMain}>
              <Text style={styles.permText}>SMS inbox</Text>
              {smsSyncedAt ? (
                <Text style={styles.sourceSub}>
                  Synced{' '}
                  {new Date(smsSyncedAt).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                  })}
                </Text>
              ) : null}
            </View>
            <PressScale
              style={styles.permBtn}
              onPress={syncSms}
              disabled={syncingSms || !supported}
              accessibilityLabel="Sync SMS now"
            >
              <Ionicons
                name={syncingSms ? 'hourglass-outline' : 'refresh'}
                size={14}
                color={mc.text}
              />
            </PressScale>
          </View>
        </Card>
      </Rise>

      <SmsReviewSheet entry={selected} onClose={() => setSelected(null)} />

      {/* Capture access popup (the gear icon) */}
      <Modal visible={showAccess} transparent animationType="none" onRequestClose={() => setShowAccess(false)}>
        <View style={styles.accessOverlay}>
          <View style={styles.accessSheet}>
            <View style={styles.accessHead}>
              <Text style={styles.accessTitle}>Capture access</Text>
              <PressScale onPress={() => setShowAccess(false)} accessibilityLabel="Close">
                <Ionicons name="close" size={20} color={mc.textDim} />
              </PressScale>
            </View>
            {supported ? (
              <>
                <View style={styles.accessRow}>
                  <View style={[styles.accessIcon, { backgroundColor: `${mc.sky}1A` }]}>
                    <Ionicons name="chatbox-outline" size={17} color={mc.sky} />
                  </View>
                  <View style={styles.accessMain}>
                    <Text style={styles.accessLabel}>SMS access</Text>
                    <Text style={styles.accessSub}>{status.smsPermission ? 'On' : 'Off'}</Text>
                  </View>
                  {status.smsPermission ? (
                    <Ionicons name="checkmark-circle" size={18} color={mc.mint} />
                  ) : (
                    <PressScale style={styles.permBtn} onPress={grantSms}>
                      <Text style={styles.permBtnText}>Grant</Text>
                    </PressScale>
                  )}
                </View>
                <View style={styles.accessRow}>
                  <View style={[styles.accessIcon, { backgroundColor: `${mc.violet}1A` }]}>
                    <Ionicons name="notifications-outline" size={17} color={mc.violet} />
                  </View>
                  <View style={styles.accessMain}>
                    <Text style={styles.accessLabel}>Notification access</Text>
                    <Text style={styles.accessSub}>{status.notificationAccess ? 'On' : 'Off'}</Text>
                  </View>
                  {status.notificationAccess ? (
                    <Ionicons name="checkmark-circle" size={18} color={mc.mint} />
                  ) : (
                    <PressScale style={styles.permBtn} onPress={openNotificationAccessSettings}>
                      <Text style={styles.permBtnText}>Enable</Text>
                    </PressScale>
                  )}
                </View>
                <Text style={styles.accessHint}>
                  Greyed out? App info → ⋮ → Allow restricted settings.
                </Text>
              </>
            ) : (
              <Text style={styles.emptyText}>Bank SMS capture runs on Android.</Text>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
