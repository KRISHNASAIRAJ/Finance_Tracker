/**
 * KeyboardRisingComposer — a chat composer that rides the keyboard.
 *
 * Reference: "Chat input that rises with the keyboard" by @nativebloomdev
 * (https://x.com/noahuiinspo/status/2131328839835898309). The input bar
 * stays glued to the top edge of the keyboard instead of snapping after a
 * layout pass.
 *
 * Implementation (rebuilt 2026-12-13 after the Describe-Meal crash):
 * the previous version used Reanimated 4's `useAnimatedKeyboard`, which
 * Reanimated has deprecated for persistent bugs — including a native
 * unsubscribe race that crashes Android when a screen using the hook
 * unmounts (software-mansion/react-native-reanimated#7659), and it
 * disables the window's default keyboard resize app-wide while mounted.
 * MealAIConfirm's empty Describe state mounted it on screen entry, so
 * tapping "Describe Meal" could take the whole app down.
 *
 * Now platform-native and crash-free:
 * - Android (`adjustResize` in the manifest): the window itself shrinks
 *   as the IME animates, carrying the bottom-anchored bar up frame-for-
 *   frame. No transform needed — and none applied (applying one would
 *   double-lift).
 * - iOS: `keyboardWillShow/WillHide` drive a Reanimated shared value
 *   with the event's own duration/easing, applied as a transform-only
 *   `translateY` so the bar glides with the keys. Parents must NOT also
 *   pad via KeyboardAvoidingView on iOS (MealAIConfirm/MealChat were
 *   updated accordingly).
 *
 * Trade-offs (deliberate):
 * - Transform-only, full opacity at every frame (the pass-3 no-fade rule).
 * - A 1px floor keeps the composer on top of the keyboard edge so no
 *   hairline gap can open between the two during the glide.
 * - Reduce-motion: snaps instantly instead of gliding, on both platforms
 *   the JS listener respects it (Android resize is system-controlled).
 */
import { STATUS_BAR_TOP_INSET } from '../theme/statusBarInset';
import React, { useEffect } from 'react';
import {
  Easing,
  Keyboard,
  Platform,
  StyleSheet,
  type KeyboardEventEasing,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion as useReanimatedReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import useReducedMotion from './meridian/useReducedMotion';

/** Bottom inset the chrome already pads for on Android (status bar). */
export function keyboardLiftInset(): number {
  return STATUS_BAR_TOP_INSET;
}

const EASINGS: Record<KeyboardEventEasing, ReturnType<typeof Easing.inOut>> = {
  easeIn: Easing.in(Easing.cubic),
  easeOut: Easing.out(Easing.cubic),
  easeInEaseOut: Easing.inOut(Easing.cubic),
  linear: Easing.linear,
  keyboard: Easing.inOut(Easing.cubic),
};

const EASING_FALLBACK = Easing.inOut(Easing.cubic);

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function KeyboardRisingComposer({ children, style }: Props) {
  const reducedMotion = useReducedMotion();
  const reanimatedReducedMotion = useReanimatedReducedMotion();
  const skipMotion = reducedMotion || reanimatedReducedMotion;
  const lift = useSharedValue(0);

  useEffect(() => {
    if (Platform.OS === 'android') return undefined;
    const showSub = Keyboard.addListener('keyboardWillShow', (e) => {
      const target = Math.max(0, e.endCoordinates.height - keyboardLiftInset());
      lift.value = withTiming(target > 0 ? -target - 1 : 0, {
        duration: skipMotion ? 0 : e.duration || 250,
        easing: EASINGS[e.easing] ?? EASING_FALLBACK,
      });
    });
    const hideSub = Keyboard.addListener('keyboardWillHide', (e) => {
      lift.value = withTiming(0, {
        duration: skipMotion ? 0 : e.duration || 250,
        easing: EASINGS[e.easing] ?? EASING_FALLBACK,
      });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [lift, skipMotion]);

  const animatedStyle = useAnimatedStyle(() => {
    if (Platform.OS === 'android') return {};
    return { transform: [{ translateY: lift.value }] };
  });

  return (
    <Animated.View style={[styles.bar, style, animatedStyle]}>{children}</Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    // Sit above siblings (e.g. the MealAIConfirm action row) while riding.
    zIndex: 1,
  },
});

export default KeyboardRisingComposer;
