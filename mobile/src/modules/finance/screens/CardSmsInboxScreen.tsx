/**
 * CardSmsInboxScreen — the review queue for auto-captured bank/card SMS.
 *
 * Messages are captured natively, scrubbed of OTP/CVV/PIN/full card number
 * and parsed in the finance store. Confident ones apply themselves; the rest
 * wait here for one tap. An OTP with no following transaction alert becomes
 * a "did the payment go through?" question.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Card, PressScale, Rise, Screen } from '../../../shared/components/meridian';
import { useAuth } from '../../../services/AuthProvider';
import {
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

export default function CardSmsInboxScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const smsInbox = useFinanceStore((s) => s.smsInbox);
  const otpQuestions = useFinanceStore((s) => s.otpQuestions);
  const undoSmsEntry = useFinanceStore((s) => s.undoSmsEntry);
  const answerOtpQuestion = useFinanceStore((s) => s.answerOtpQuestion);

  const supported = isSmsCaptureSupported();
  const [status, setStatus] = useState<SmsCaptureStatus>(EMPTY_STATUS);
  const [selected, setSelected] = useState<SmsInboxEntry | null>(null);
  const [now, setNow] = useState(Date.now());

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

  return (
    <Screen bottomInset={40}>
      <Rise index={0}>
        <View style={styles.appBar}>
          <PressScale onPress={() => navigation.goBack()} scale={0.9} style={styles.iconButton}>
            <Ionicons name="arrow-back" size={19} color={mc.text} />
          </PressScale>
          <Text style={styles.logoText}>Auto-capture</Text>
          <View style={styles.appBarSpacer} />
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

      {supported ? (
        <Rise index={2}>
          <Card pad={false} style={styles.setupCard}>
            <View style={styles.permRow}>
              <Ionicons
                name={status.smsPermission ? 'checkmark-circle' : 'ellipse-outline'}
                size={17}
                color={status.smsPermission ? mc.mint : mc.textFaint}
              />
              <Text style={styles.permText}>SMS access</Text>
              {status.smsPermission ? (
                <Text style={styles.permOk}>On</Text>
              ) : (
                <PressScale style={styles.permBtn} onPress={grantSms}>
                  <Text style={styles.permBtnText}>Grant</Text>
                </PressScale>
              )}
            </View>
            <View style={[styles.permRow, styles.permDivider]}>
              <Ionicons
                name={status.notificationAccess ? 'checkmark-circle' : 'ellipse-outline'}
                size={17}
                color={status.notificationAccess ? mc.mint : mc.textFaint}
              />
              <Text style={styles.permText}>Notification access</Text>
              {status.notificationAccess ? (
                <Text style={styles.permOk}>On</Text>
              ) : (
                <PressScale style={styles.permBtn} onPress={openNotificationAccessSettings}>
                  <Text style={styles.permBtnText}>Enable</Text>
                </PressScale>
              )}
            </View>
            <Text style={styles.setupHint}>
              Greyed out? App info → ⋮ → Allow restricted settings.
            </Text>
          </Card>
        </Rise>
      ) : (
        <Rise index={2}>
          <Card>
            <Text style={styles.emptyText}>
              Bank SMS capture runs on Android. On other platforms use statement import.
            </Text>
          </Card>
        </Rise>
      )}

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
          {history.map((entry) => (
            <SmsHistoryRow
              key={entry.id}
              entry={entry}
              onUndo={() => undoSmsEntry(entry.id, user?.id)}
            />
          ))}
        </Rise>
      )}

      <SmsReviewSheet entry={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}
