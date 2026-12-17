/**
 * SmsHistoryScreen — the full list of applied/ignored captured messages.
 * Opened from "View all" next to the inbox's three-row Recent section.
 */
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Label, Screen, TopBar } from '../../../shared/components/meridian';
import { useAuth } from '../../../services/AuthProvider';
import { useFinanceStore } from '../store';
import { SmsHistoryRow } from '../sms/SmsHistoryRow';
import type { FinanceStackParamList } from '../../../navigation/RootNavigator';
import { styles } from './CardSmsInboxScreen.styles';

type Nav = NativeStackNavigationProp<FinanceStackParamList, 'SmsHistory'>;

export default function SmsHistoryScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const smsInbox = useFinanceStore((s) => s.smsInbox);
  const undoSmsEntry = useFinanceStore((s) => s.undoSmsEntry);
  const reopenSmsEntry = useFinanceStore((s) => s.reopenSmsEntry);

  const history = useMemo(
    () => [...smsInbox]
      .reverse()
      .filter((e) => e.parsed.kind !== 'otp' && (e.status === 'applied' || e.status === 'ignored')),
    [smsInbox],
  );

  return (
    <Screen bottomInset={40}>
      <TopBar title="Recent captures" onBack={() => navigation.goBack()} />
      <Label style={styles.sectionTitle}>{history.length} CAPTURED</Label>
      {history.length === 0 ? (
        <Text style={styles.emptyText}>Nothing captured yet.</Text>
      ) : (
        history.map((entry) => (
          <SmsHistoryRow
            key={entry.id}
            entry={entry}
            onUndo={() => undoSmsEntry(entry.id, user?.id)}
            onEdit={() => {
              reopenSmsEntry(entry.id, user?.id);
              navigation.navigate('CardSmsInbox', { entryId: entry.id });
            }}
          />
        ))
      )}
    </Screen>
  );
}
