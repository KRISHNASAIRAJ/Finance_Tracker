/**
 * SwipeActions — swipe a row left to reveal trailing action buttons.
 *
 * Built on RN's PanResponder (no extra native dependency). The child keeps
 * its own taps; the responder only claims horizontal drags, and an open row
 * closes on the next tap anywhere on it.
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface SwipeAction {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Text/icon colour. */
  color: string;
  /** Button background. */
  bg: string;
  onPress: () => void;
}

interface Props {
  actions: SwipeAction[];
  /** Width of each revealed button. */
  actionWidth?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export default function SwipeActions({
  actions,
  actionWidth = 74,
  style,
  children,
}: Props) {
  const max = actions.length * actionWidth;
  const tx = useRef(new Animated.Value(0)).current;
  const startRef = useRef(0);
  const [open, setOpen] = useState(false);
  /** A drag in progress: the action layer must be visible while swiping. */
  const [dragging, setDragging] = useState(false);
  const openRef = useRef(false);

  const settle = (next: boolean) => {
    openRef.current = next;
    setOpen(next);
    Animated.spring(tx, {
      toValue: next ? -max : 0,
      useNativeDriver: true,
      damping: 20,
      stiffness: 200,
    }).start();
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderGrant: () => {
          setDragging(true);
          startRef.current = openRef.current ? -max : 0;
          tx.stopAnimation();
        },
        onPanResponderMove: (_e, g) => {
          tx.setValue(Math.min(0, Math.max(-max, startRef.current + g.dx)));
        },
        onPanResponderRelease: (_e, g) => {
          const position = startRef.current + g.dx;
          setDragging(false);
          settle(position < -max / 2 || g.vx < -0.4);
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          settle(openRef.current);
        },
      }),
    // settle only reads refs/state setters; max is the real dependency.
    [max],
  );

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.actions, { width: max }, !open && !dragging && styles.actionsHidden]}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            onPress={() => {
              settle(false);
              a.onPress();
            }}
            style={[styles.action, { width: actionWidth, backgroundColor: a.bg }]}
            accessibilityRole="button"
            accessibilityLabel={a.label}
          >
            <Ionicons name={a.icon} size={18} color={a.color} />
            <Text style={[styles.actionText, { color: a.color }]}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <Animated.View style={{ transform: [{ translateX: tx }] }} {...responder.panHandlers}>
        {children}
      </Animated.View>
      {open ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => settle(false)}
          accessibilityLabel="Close actions"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    borderRadius: 16,
  },
  actions: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    flexDirection: 'row',
  },
  // Closed and not being dragged: the delete panel is not painted at all, so
  // it can never show through or peek out under a row.
  actionsHidden: {
    opacity: 0,
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionText: {
    fontSize: 10,
    fontWeight: '600',
  },
});
