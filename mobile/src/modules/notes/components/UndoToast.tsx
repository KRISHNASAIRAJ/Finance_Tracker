/** Undo toast for a swiped-to-delete note. Appears instantly (no fade). */
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc, mr } from '../../../shared/theme/meridian';
import PressScale from '../../../shared/components/meridian/PressScale';

interface Props {
  message: string;
  onUndo: () => void;
  onDone: () => void;
  durationMs?: number;
}

export default function UndoToast({ message, onUndo, onDone, durationMs = 4000 }: Props) {
  useEffect(() => {
    const timer = setTimeout(onDone, durationMs);
    return () => clearTimeout(timer);
  }, [onDone, durationMs]);

  return (
    <View style={styles.toast}>
      <Text style={styles.message} numberOfLines={1}>{message}</Text>
      <PressScale onPress={onUndo} scale={0.94} accessibilityLabel="Undo delete">
        <Text style={styles.undo}>Undo</Text>
      </PressScale>
      <Ionicons name="checkmark-circle" size={16} color={mc.mint} />
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: mc.cardAlt,
    borderRadius: mr.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: mc.line,
  },
  message: { flex: 1, fontSize: 13, color: mc.text },
  undo: { fontSize: 13, fontWeight: '600', color: mc.amber },
});
