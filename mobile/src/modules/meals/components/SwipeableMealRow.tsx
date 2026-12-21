/**
 * SwipeableMealRow - swipe a logged meal to the left and its actions are
 * revealed: Edit and Delete. PanResponder + Animated, no new dependency (the
 * same approach as the notes list row).
 */
import React, { useRef } from 'react';
import { Animated, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { tc } from '../../../shared/theme/tracend';
import useReducedMotion from '../../../shared/components/meridian/useReducedMotion';

/** Width of one revealed action button. */
const ACTION_W = 76;
const OPEN_X = -ACTION_W * 2;

interface Props {
  onEdit: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}

export default function SwipeableMealRow({ onEdit, onDelete, children }: Props) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openedRef = useRef(false);
  const reduced = useReducedMotion();

  const settle = (open: boolean) => {
    openedRef.current = open;
    if (reduced) {
      translateX.setValue(open ? OPEN_X : 0);
      return;
    }
    Animated.spring(translateX, {
      toValue: open ? OPEN_X : 0,
      useNativeDriver: true,
      tension: 120,
      friction: 18,
    }).start();
  };

  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, gesture) =>
        Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
      onPanResponderMove: (_e, gesture) => {
        const base = openedRef.current ? OPEN_X : 0;
        translateX.setValue(Math.min(0, Math.max(OPEN_X, base + gesture.dx)));
      },
      onPanResponderRelease: (_e, gesture) => {
        const base = openedRef.current ? OPEN_X : 0;
        const x = base + gesture.dx;
        // A short swipe opens, a long one past the actions closes again.
        settle(x < OPEN_X / 2);
      },
      onPanResponderTerminate: () => settle(openedRef.current),
    })
  ).current;

  return (
    <View style={styles.wrap}>
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.action, styles.edit]}
          onPress={() => {
            settle(false);
            onEdit();
          }}
          accessibilityLabel="Edit meal"
        >
          <Ionicons name="create-outline" size={18} color={tc.textPrimary} />
          <Text style={styles.editText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.action, styles.delete]}
          onPress={() => {
            settle(false);
            onDelete();
          }}
          accessibilityLabel="Delete meal"
        >
          <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
          <Text style={styles.deleteText}>Delete</Text>
        </TouchableOpacity>
      </View>
      <Animated.View {...responder.panHandlers} style={{ transform: [{ translateX }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', overflow: 'hidden', borderRadius: 24 },
  actions: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    flexDirection: 'row',
  },
  action: {
    width: ACTION_W,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  edit: { backgroundColor: tc.surfaceRaised },
  delete: { backgroundColor: '#E8002A' },
  editText: { fontSize: 11, fontWeight: '600', color: tc.textPrimary },
  deleteText: { fontSize: 11, fontWeight: '600', color: '#FFFFFF' },
});
