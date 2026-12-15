/**
 * statusBarInset — the top padding every screen needs so its content
 * clears the Android status/notification bar.
 *
 * The app runs edge-to-edge (edgeToEdgeEnabled), so `StatusBar.currentHeight`
 * returns 0 and the old `StatusBar.currentHeight || 24` fallback left only
 * 24dp — not enough on devices with a taller status bar, so headers drew
 * underneath the clock/battery icons. The real inset comes from
 * react-native-safe-area-context's synchronous `initialWindowMetrics`
 * (available at module load, so static StyleSheets can use it, and it works
 * outside <SafeAreaProvider> too — e.g. the AuthGate, which renders before
 * the provider mounts).
 */
import { Platform, StatusBar } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

/** Top inset (dp) for screen roots on Android; 0 on iOS (native SafeAreaView pads there). */
export const STATUS_BAR_TOP_INSET: number =
  Platform.OS === 'android'
    ? Math.max(
        initialWindowMetrics?.insets.top ?? 0,
        StatusBar.currentHeight || 0,
        24,
      )
    : 0;
