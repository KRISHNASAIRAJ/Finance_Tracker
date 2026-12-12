/**
 * KeyboardRisingComposer — a chat composer that rides the keyboard.
 *
 * Reference: "Chat input that rises with the keyboard" by @nativebloomdev
 * (https://x.com/noahuiinspo/status/2131328439835898309). The input bar
 * stays glued to the top edge of the keyboard and glides with it —
 * frame-for-frame — instead of snapping after a layout pass.
 *
 * Mechanism: Reanimated's `useAnimatedKeyboard` reports the live IME
 * height on the UI thread. Subtracting the system-bar inset that the app
 * already pads for (status-bar height on Android, 0 on iOS) gives the
 * overlap to lift by, applied synchronously via `transform: translateY`
 * — no JS-thread round-trip, so the composer never lags behind the keys
 * and never ends up hidden under them.
 *
 * Trade-offs (deliberate):
 * - Transform-only: the composer is drawn at its keyboard-open spot and
 *   pulled down by the closed keyboard height. Layout height (and every
 *   sibling) is untouched, so the message list never reflows mid-glide
 *   and the input can never be double-lifted by a parent avoiding view.
 * - No opacity: full opacity at every frame (the pass-3 no-fade rule).
 * - A 1px floor keeps the composer on top of the keyboard edge so no
 *   hairline gap can open between the two during the glide.
 */
import React from 'react';
import {
  Platform,
  StatusBar,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion as useReanimatedReducedMotion,
} from 'react-native-reanimated';
import useReducedMotion from './meridian/useReducedMotion';

/** Bottom inset the chrome already pads for on Android (status bar). */
export function keyboardLiftInset(): number {
  return Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;
}

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function KeyboardRisingComposer({ children, style }: Props) {
  const { height } = useAnimatedKeyboard();
  const reducedMotion = useReducedMotion();
  const reanimatedReducedMotion = useReanimatedReducedMotion();
  const skipTransform = reducedMotion || reanimatedReducedMotion;

  const animatedStyle = useAnimatedStyle(() => {
    if (skipTransform) return {};
    const lift = Math.max(0, height.value - keyboardLiftInset());
    return { transform: [{ translateY: lift > 0 ? -lift - 1 : 0 }] };
  });

  return <Animated.View style={[styles.bar, style, animatedStyle]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  bar: {
    // Sit above siblings (e.g. the MealAIConfirm action row) while riding.
    zIndex: 1,
  },
});

export default KeyboardRisingComposer;
