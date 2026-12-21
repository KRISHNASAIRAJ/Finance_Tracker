/**
 * DraggableFab — floating action button that can be dragged anywhere on screen.
 * Position is clamped to the safe area and persisted per-screen via AsyncStorage.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { IS_LIGHT } from '../theme/themeMode';
import useReducedMotion from './meridian/useReducedMotion';

interface DraggableFabProps {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  size?: number;
  storageKey: string;
  onPress: () => void;
  accessibilityLabel?: string;
}

const FAB_SIZE = 56;
const EDGE_PADDING = 16;
const BOTTOM_PADDING = 96;

export default function DraggableFab({ icon, color, size = 24, storageKey, onPress, accessibilityLabel = 'Quick action' }: DraggableFabProps) {
  const reduced = useReducedMotion();
  const { width: screenW, height: screenH } = Dimensions.get('window');
  const initialX = screenW - FAB_SIZE - EDGE_PADDING;
  const initialY = screenH - FAB_SIZE - BOTTOM_PADDING;

  const pan = useRef(new Animated.ValueXY({ x: initialX, y: initialY })).current;
  const scale = useRef(new Animated.Value(1)).current;
  const positionRef = useRef({ x: initialX, y: initialY });
  const pressedRef = useRef(false);
  const savedRef = useRef(false);
  /** True once the finger moved far enough to be a drag, not a tap. */
  const movedRef = useRef(false);
  // The PanResponder below is created once; this keeps onPress current.
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!mounted || !raw) return;
        const pos = JSON.parse(raw) as { x: number; y: number };
        const maxX = screenW - FAB_SIZE - EDGE_PADDING;
        const maxY = screenH - FAB_SIZE - BOTTOM_PADDING;
        positionRef.current = {
          x: Math.min(Math.max(pos.x, EDGE_PADDING), maxX),
          y: Math.min(Math.max(pos.y, EDGE_PADDING), maxY),
        };
        pan.setValue(positionRef.current);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [storageKey, pan, screenW, screenH]);

  const persistPosition = useCallback(() => {
    if (savedRef.current) return;
    savedRef.current = true;
    AsyncStorage.setItem(storageKey, JSON.stringify(positionRef.current)).catch(() => {});
    setTimeout(() => { savedRef.current = false; }, 300);
  }, [storageKey]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pressedRef.current = true;
        movedRef.current = false;
        pan.stopAnimation();
        if (!reduced) {
          Animated.spring(scale, { toValue: 0.88, useNativeDriver: true, damping: 10, stiffness: 300 }).start();
        }
      },
      onPanResponderMove: (_evt, gesture) => {
        if (Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6) movedRef.current = true;
        const maxX = screenW - FAB_SIZE - EDGE_PADDING;
        const maxY = screenH - FAB_SIZE - BOTTOM_PADDING;
        const x = Math.min(Math.max(initialX + gesture.dx, EDGE_PADDING), maxX);
        const y = Math.min(Math.max(initialY + gesture.dy, EDGE_PADDING), maxY);
        positionRef.current = { x, y };
        pan.setValue({ x, y });
      },
      onPanResponderRelease: () => {
        pressedRef.current = false;
        if (!reduced) {
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 8, stiffness: 400 }).start();
        }
        // A gesture that never really moved is a TAP: run the action. The
        // parent responder owns the touch, so an inner Touchable's onPress
        // would never fire on its own.
        if (!movedRef.current) onPressRef.current();
        persistPosition();
      },
      onPanResponderTerminate: () => {
        pressedRef.current = false;
        if (!reduced) {
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 8, stiffness: 400 }).start();
        }
        persistPosition();
      },
    })
  ).current;

  return (
    <Animated.View
      style={[styles.wrapper, { transform: [...pan.getTranslateTransform(), { scale }] }]}
      {...panResponder.panHandlers}
    >
      {/* Plain view: the wrapper owns the touch and decides tap vs drag. */}
      <View
        style={styles.fab}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
      >
        <Ionicons name={icon} size={size} color={color} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10,
  },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    // Dark: ghost glass. Light: solid signal-orange disc (reference accent).
    backgroundColor: IS_LIGHT ? '#FF4B1F' : 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: IS_LIGHT ? 'rgba(20,19,16,0.08)' : 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(IS_LIGHT
      ? {
          shadowColor: '#141310',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.22,
          shadowRadius: 14,
          elevation: 6,
        }
      : {}),
  },
});
