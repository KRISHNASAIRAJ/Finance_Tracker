/**
 * SmsHistoryRow — one applied/ignored capture, shared by the inbox's Recent
 * list and the full history screen.
 *
 * The whole row is the editor entry point (no pencil icon): tapping it opens
 * the capture for review. Undo stays a separate quick action.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Chip, PressScale } from '../../../shared/components/meridian';
import type { SmsInboxEntry } from '../store';
import { entryTitle, formatWhen, kindColor, kindIcon } from './smsPresentation';
import { styles } from '../screens/CardSmsInboxScreen.styles';

interface Props {
  entry: SmsInboxEntry;
  onUndo?: () => void;
  /** Open this capture for review / edit (the whole row is the target). */
  onEdit?: () => void;
}

export function SmsHistoryRow({ entry, onUndo, onEdit }: Props) {
  const sourceIcon =
    entry.parsed.source === 'email'
      ? 'mail-outline'
      : entry.parsed.source === 'notification'
        ? 'notifications-outline'
        : 'chatbox-outline';
  return (
    <PressScale
      onPress={onEdit}
      disabled={!onEdit}
      scale={0.99}
      style={styles.row}
      accessibilityLabel={onEdit ? `Open ${entryTitle(entry)}` : undefined}
    >
      <View style={[styles.rowIcon, { backgroundColor: `${kindColor(entry)}1A` }]}>
        <Ionicons name={kindIcon(entry)} size={17} color={kindColor(entry)} />
      </View>
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {entryTitle(entry)}
        </Text>
        <View style={styles.rowSubWrap}>
          <Ionicons name={sourceIcon} size={11} color={mc.textFaint} />
          <Text style={styles.rowSub} numberOfLines={1}>
            {[
              entry.parsed.accountLast4 ? `A/c •••• ${entry.parsed.accountLast4}` : null,
              entry.parsed.cardLast4 ? `•••• ${entry.parsed.cardLast4}` : null,
              formatWhen(entry.parsed.receivedAt),
            ].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      <View style={styles.rowRight}>
        <Chip size="sm" color={entry.status === 'applied' ? mc.mint : mc.textFaint}>
          {entry.status === 'applied' ? 'Applied' : entry.note ?? 'Ignored'}
        </Chip>
        {entry.status === 'applied' && onUndo ? (
          <PressScale onPress={onUndo}>
            <Text style={styles.undoText}>Undo</Text>
          </PressScale>
        ) : null}
      </View>
    </PressScale>
  );
}
