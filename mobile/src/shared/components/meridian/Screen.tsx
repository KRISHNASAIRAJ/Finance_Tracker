/**
 * Screen — the page frame every reskinned screen uses.
 *
 * One canvas, the Android status-bar inset handled once, and a scroll view
 * with the Meridian gutters.
 *
 * Keyboard behaviour: with `adjustResize` the window shrinks when the
 * keyboard opens, but RN's ScrollView does not scroll the focused input
 * into view on Android — lower form fields ended up hidden behind the
 * keyboard. Screen therefore tracks scroll offset and, whenever the
 * keyboard shows (and shortly after a focus lands), measures the focused
 * input in window coordinates and scrolls it above the keyboard.
 */
import React, { forwardRef, useCallback, useContext, useEffect, useRef } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { mc } from '../../theme/meridian';
import { STATUS_BAR_TOP_INSET } from '../../theme/statusBarInset';

interface ScreenProps {
  children: React.ReactNode;
  /** Render a ScrollView (default) or a plain View. */
  scroll?: boolean;
  /** Bottom padding — leave room for the floating tab bar. */
  bottomInset?: number;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  /** Forwarded to the ScrollView. */
  onScroll?: any;
  scrollEventThrottle?: number;
  /** Overlay layer rendered above the scroll content (e.g. a FAB). */
  floating?: React.ReactNode;
}

const Screen = forwardRef<ScrollView | null, ScreenProps>(function Screen(
  {
    children,
    scroll = true,
    bottomInset = 110,
    contentStyle,
    style,
    onScroll,
    scrollEventThrottle = 16,
    floating,
  }: ScreenProps,
  ref
) {
  const innerRef = useRef<ScrollView | null>(null);
  const scrollOffset = useRef(0);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setRefs = useCallback(
    (node: ScrollView | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') {
        (ref as (instance: ScrollView | null) => void)(node);
      } else if (ref) {
        (ref as React.MutableRefObject<ScrollView | null>).current = node;
      }
    },
    [ref],
  );

  const scrollFocusedIntoView = useCallback(() => {
    const sv: any = innerRef.current;
    if (!sv) return;
    let input: any = null;
    try {
      input = (TextInput as any)?.State?.currentlyFocusedInput?.() ?? null;
    } catch {
      input = null;
    }
    if (!input?.measureInWindow || !sv.measureInWindow) return;
    input.measureInWindow((_ix: number, iy: number, _iw: number, _ih: number) => {
      sv.measureInWindow((_sx: number, sy: number, _sw: number, _sh: number) => {
        // Keep the input ~110dp below the visible top edge of the (shrunk)
        // scroll viewport, i.e. comfortably above the keyboard.
        const targetTop = sy + 110;
        const delta = iy - targetTop;
        if (delta > 0) {
          sv.scrollTo({ y: Math.max(0, scrollOffset.current + delta), animated: true });
        } else if (iy < sy + 24) {
          sv.scrollTo({ y: Math.max(0, scrollOffset.current + delta), animated: true });
        }
      });
    });
  }, []);

  useEffect(() => {
    if (!scroll) return undefined;
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      if (focusTimer.current) clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(scrollFocusedIntoView, 80);
    });
    return () => {
      showSub.remove();
      if (focusTimer.current) clearTimeout(focusTimer.current);
    };
  }, [scroll, scrollFocusedIntoView]);

  const handleScroll = useCallback(
    (e: any) => {
      scrollOffset.current = e?.nativeEvent?.contentOffset?.y ?? scrollOffset.current;
      onScroll?.(e);
    },
    [onScroll],
  );

  // Top inset: edge-to-edge makes StatusBar.currentHeight unreliable (0),
  // so take the live safe-area inset when a provider is mounted and fall
  // back to the synchronous initial-metrics value otherwise. Reading the
  // context directly (instead of useSafeAreaInsets) avoids throwing when
  // Screen is rendered outside a provider (tests, isolated mounts).
  const insets = useContext(SafeAreaInsetsContext);
  const topInset = Math.max(
    insets?.top ?? 0,
    Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0,
    STATUS_BAR_TOP_INSET,
  );

  const pad = {
    paddingHorizontal: 18,
    paddingBottom: bottomInset,
    gap: 10,
  };

  // No ScreenEnter fade wrapper here: every reskinned screen already
  // animates its cards with Rise springs, and stacking a second
  // opacity-0 container fade under the native slide transition made
  // screens start blank and blink in (the reported "flicker"). The
  // native transition + Rise springs are the one entrance system.
  if (!scroll) {
    return (
      <View style={[styles.root, { paddingTop: topInset }, style]}>
        <View style={[styles.body, contentStyle]}>{children}</View>
        {floating}
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: topInset }, style]}>
      <ScrollView
        ref={setRefs}
        style={styles.flex}
        contentContainerStyle={[styles.content, pad, contentStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onScroll={handleScroll}
        scrollEventThrottle={Math.max(16, scrollEventThrottle)}
      >
        {children}
      </ScrollView>
      {floating}
    </View>
  );
});

export default Screen;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: mc.canvas,
    // paddingTop is applied inline from the live safe-area inset (topInset).
  },
  flex: { flex: 1 },
  content: {
    paddingTop: 4,
  },
  body: {
    flex: 1,
  },
});
