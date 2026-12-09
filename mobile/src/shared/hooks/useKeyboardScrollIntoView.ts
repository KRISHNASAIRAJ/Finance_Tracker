/**
 * useKeyboardScrollIntoView — keep the focused text field visible above the
 * keyboard inside a plain ScrollView.
 *
 * With `adjustResize` the window shrinks when the keyboard opens, but RN's
 * ScrollView does not scroll the focused input into view on Android, so lower
 * form fields end up hidden behind the keyboard. This tracks the scroll offset
 * and, whenever the keyboard shows, measures the focused input in window
 * coordinates and scrolls it above the keyboard.
 *
 * (The shared `Screen` component has the same logic built in; use this hook on
 * screens that own their ScrollView.)
 */
import { useCallback, useEffect, useRef } from 'react';
import {
  Keyboard,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
} from 'react-native';

export function useKeyboardScrollIntoView() {
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollOffset = useRef(0);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollFocusedIntoView = useCallback(() => {
    const sv: any = scrollRef.current;
    if (!sv) return;
    let input: any = null;
    try {
      input = (TextInput as any)?.State?.currentlyFocusedInput?.() ?? null;
    } catch {
      input = null;
    }
    if (!input?.measureInWindow || !sv.measureInWindow) return;
    input.measureInWindow((_ix: number, iy: number) => {
      sv.measureInWindow((_sx: number, sy: number) => {
        // Keep the input ~110dp below the visible top edge of the (shrunk)
        // scroll viewport, i.e. comfortably above the keyboard.
        const targetTop = sy + 110;
        const delta = iy - targetTop;
        if (delta > 0 || iy < sy + 24) {
          sv.scrollTo({ y: Math.max(0, scrollOffset.current + delta), animated: true });
        }
      });
    });
  }, []);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      if (focusTimer.current) clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(scrollFocusedIntoView, 80);
    });
    return () => {
      showSub.remove();
      if (focusTimer.current) clearTimeout(focusTimer.current);
    };
  }, [scrollFocusedIntoView]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffset.current = e?.nativeEvent?.contentOffset?.y ?? scrollOffset.current;
  }, []);

  return { scrollRef, onScroll, scrollEventThrottle: 16 };
}
