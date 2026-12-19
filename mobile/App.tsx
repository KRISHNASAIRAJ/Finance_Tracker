/**
 * App — Root component: providers, background task registration, notification setup, and navigation.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState, AppStateStatus, LogBox, Linking, ScrollView, StyleSheet, Text,
  ToastAndroid, TouchableOpacity,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { CommonActions, NavigationContainer } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';

import RootNavigator from './src/navigation/RootNavigator';
import DrawerMenu from './src/shared/components/DrawerMenu';
import LoadingScreen from './src/shared/components/LoadingScreen';
import { navigationTheme } from './src/shared/theme/colors';
import { IS_LIGHT } from './src/shared/theme/themeMode';
import RestorePrompt from './src/shared/components/RestorePrompt';
import AuthGate from './src/shared/components/AuthGate';
import { HoldConfirmHost, installHoldAlerts } from './src/shared/components/HoldConfirm';
import { exportAllData, TASK_NAME, cleanOldBackups } from './src/services/backupService';
import { scheduleNextBackup, registerBackupTask } from './src/services/backupScheduler';
import { scheduleAllReminders, TASK_ACTION_COMPLETE, TASK_ACTION_SNOOZE, PEOPLE_ACTION_CALL } from './src/services/notificationService';
import { loadIpos } from './src/modules/ipos/hooks/useIpoFeed';
import { setupNotificationHandler } from './src/services/pushNotifications';
import { applyMealReminderUpdatePolicy } from './src/services/mealReminderPolicy';
import { AuthProvider } from './src/services/AuthProvider';
import { registerSyncTask } from './src/services/syncScheduler';
import { registerSleepLiveSync, triggerSleepLiveSync } from './src/services/sleepLiveSync';
import { processSyncQueue } from './src/services/syncQueue';
import { promptBatteryOptimization } from './src/services/batteryOptimization';
import { pushStatsWidget } from './src/services/statsWidget';
import { runMarketSyncWatchdog } from './src/services/marketSyncWatchdog';
import { scheduleMedicationReminders, handleMedicationAction } from './src/services/medicationReminders';
import { handleTaskNotificationAction } from './src/services/taskNotificationActions';
import { startMotionTracking } from './src/modules/sleep/sleepMotion';
import { autoSaveLastNight } from './src/modules/sleep/autoSave';
import { useSleepStore } from './src/modules/sleep/store';
import { pushSleepWidget } from './src/services/sleepWidget';
import { clearSmsCaptureNotifications } from './src/services/smsCapture';
import { navigationRef } from './src/navigation/navigationRef';
import {
  moreStackNavigationState,
  navigationStateForNotificationData,
  tabStackNavigationState,
  taskDetailNavigationState,
  tasksDashboardNavigationState,
} from './src/navigation/notificationNavigation';
import { seedGarageData } from './src/modules/garage/store';
import { seedFixedExpenseFixes, seedCardAmcFixes, applyScheduledFixedExpenseChanges } from './src/modules/finance/store';

/**
 * Mic FAB bottom offset per tab-root screen. Finance/Tasks/Garage roots
 * have their own red add FAB at bottom:92 right:18 — the mic stacks above
 * it instead of overlapping. Tab names are included as fallbacks for the
 * brief moment before a tab's nested stack state exists.
 */
const ASSISTANT_FAB_BOTTOM: Record<string, number> = {
  FinanceHome: 168,
  FinanceTab: 168,
  TasksDashboard: 168,
  TasksTab: 168,
  GarageDashboard: 168,
  GarageTab: 168,
  MainHome: 96,
  HomeTab: 96,
  InvestmentsDashboard: 96,
  InvestmentsTab: 96,
};

/**
 * AssistantFab — floating mic button on tab-root screens that opens the
 * AI voice/text assistant. Hidden on detail/form screens so it never
 * covers their own actions.
 *
 * NOTE: this renders as a sibling of the navigators inside
 * NavigationContainer, so navigation hooks (useNavigationState etc.)
 * throw — track the focused route via navigationRef + its 'state' event
 * instead.
 */
function AssistantFab() {
  const [routeName, setRouteName] = useState<string | undefined>(undefined);

  useEffect(() => {
    const update = () => {
      const nav: any = navigationRef as any;
      const state = nav.getRootState?.() ?? nav.getState?.();
      let route: any = state?.routes?.[state.index ?? 0];
      while (route?.state) {
        const nested = route.state;
        route = nested.routes[nested.index ?? 0];
        if (!route) break;
      }
      setRouteName(route?.name as string | undefined);
    };
    update();
    const nav: any = navigationRef as any;
    const unsubscribe = nav.addListener?.('state', update);
    // Belt-and-braces re-reads: covers tabs whose nested state wasn't
    // ready when the listener attached (e.g. first visit to Wealth).
    const interval = setInterval(update, 2500);
    return () => {
      clearInterval(interval);
      try {
        unsubscribe?.();
      } catch (e) {
        /* ref already torn down */
        __DEV__ && console.warn('[App] suppressed error', e);
      }
    };
  }, []);

  const bottom = routeName ? ASSISTANT_FAB_BOTTOM[routeName] : undefined;
  if (bottom === undefined) return null;
  return (
    <TouchableOpacity
      onPress={() => (navigationRef as any).navigate('Assistant')}
      accessibilityRole="button"
      accessibilityLabel="Open AI assistant"
      style={[assistantFabStyles.fab, { bottom }]}
      activeOpacity={0.85}
    >
      <Ionicons name="mic-outline" size={24} color="#0A0A0C" />
    </TouchableOpacity>
  );
}

const assistantFabStyles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#9B8CFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 24,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    zIndex: 999,
  },
});

TaskManager.defineTask(TASK_NAME, async () => {
  try {
    await exportAllData();
    await cleanOldBackups(30);
    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

// Background handling for notification ACTION buttons (pill Skip/Remind
// AND task Mark-as-complete/Snooze). Defined at module scope so it is
// registered even when the app is not running: expo-notifications runs
// this headlessly on an action tap instead of launching the UI — task
// actions previously had no background task, so Android foregrounded
// the app (and the cold-start replay could navigate to the task) when
// the user pressed "Mark as complete". The task-name string is kept
// from the medication-only version so the existing native registration
// keeps resolving after an update.
const NOTIFICATION_ACTION_TASK = 'meridian-medication-action';
TaskManager.defineTask(NOTIFICATION_ACTION_TASK, async ({ data, actionIdentifier }: any) => {
  try {
    const handled = await handleMedicationAction(actionIdentifier, data ?? {});
    if (!handled) {
      await handleTaskNotificationAction(actionIdentifier, data ?? {});
    }
  } catch (e) {
    /* best-effort */
    __DEV__ && console.warn('[App] suppressed error', e);
  }
  return BackgroundFetch.BackgroundFetchResult.NoData;
});

/**
 * Refresh the weather (cached for three hours) and repaint the home-screen
 * widget. Called on open and on every foreground. The service reuses a
 * reading for three hours, so this only costs a request when it is stale.
 */
async function refreshWeather(): Promise<void> {
  try {
    const { getWeather } = require('./src/services/weather');
    const reading = await getWeather();
    if (!reading) return;
    await pushSleepWidget();
  } catch (_e) { /* the weather is optional — never break the app */  __DEV__ && console.warn('[App] suppressed error', _e); }
}

LogBox.ignoreLogs([
  /expo-notifications.*removed from Expo Go/,
]);

/**
 * Refresh the weather and repaint the home-screen widget.
 *
 * Called when the app is opened and every time it comes back to the
 * foreground. The reading itself is reused for three hours, so this only
 * costs a request when the weather is actually stale — and the home-screen
 * weather card then has a fresh reading waiting for it.
 */

// Shared container ref (re-exported for backwards compatibility with any
// code importing it from App).
export { navigationRef };

/**
 * The launch loading overlay must never take the app down with it — if it
 * throws on some device, we render nothing rather than crash the root.
 */
class LoadingBoundary extends React.Component<
  React.PropsWithChildren<object>,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * In a release build a render exception used to leave a silent blank screen.
 * Show the real error on device instead, so a failure is visible and reportable.
 */
class RootErrorBoundary extends React.Component<
  React.PropsWithChildren<object>,
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: any) {
    console.error('[App] root render error:', error, info?.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <ScrollView style={{ flex: 1, backgroundColor: '#0A0A0C', padding: 24 }}>
          <Text style={{ color: '#ff6b6b', fontSize: 18, fontWeight: '800' }}>
            Meridian hit an error
          </Text>
          <Text style={{ color: '#ffffff', fontSize: 14, marginTop: 16 }}>
            {this.state.error.message}
          </Text>
          <Text style={{ color: '#9aa0a6', fontSize: 10, marginTop: 16 }}>
            {String(this.state.error.stack || '').slice(0, 2000)}
          </Text>
          <TouchableOpacity
            onPress={() => this.setState({ error: null })}
            style={{ marginTop: 24, padding: 14, borderRadius: 10, backgroundColor: '#7C3AED' }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '700', textAlign: 'center' }}>Retry</Text>
          </TouchableOpacity>
        </ScrollView>
      );
    }
    return this.props.children;
  }
}

// Every destructive Alert in the app becomes the shared hold-to-delete sheet.
installHoldAlerts();

export default function App() {
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    registerBackupTask();
    scheduleNextBackup();
    registerSyncTask();
    registerSleepLiveSync();
    triggerSleepLiveSync();
    seedGarageData();
    seedFixedExpenseFixes();
    seedCardAmcFixes();
    // Applies the armed 2027-01-01 SIP amount changes on the first boot on/
    // after that date (exits immediately otherwise). The sync queue attaches
    // the session user id on flush, so no userId is needed here.
    applyScheduledFixedExpenseChanges().catch(() => {});
    applyMealReminderUpdatePolicy()
      .catch(() => {})
      .then(() => {
        // Refresh the IPO calendar in the background; it re-arms its own
        // reminders when new dates land (never blocks the other schedules).
        loadIpos().catch(() => {});
        scheduleAllReminders();
        // Pill reminders are scheduled a moment later so the persisted
        // medication list has finished hydrating.
        setTimeout(() => scheduleMedicationReminders().catch(() => {}), 1500);
        setTimeout(() => promptBatteryOptimization(), 3000);
      });

    // The automatic sleep tracker only runs at night (21:30 → 09:30 by
    // default). Re-arm it whenever the app opens: during the day it just
    // schedules tonight's start, inside the window it (re)starts the
    // tracker.
    try {
      const { useSleepStore } = require('./src/modules/sleep/store');
      const { startMotionTracking, isSleepMotionAvailable } = require('./src/modules/sleep/sleepMotion');
      if (isSleepMotionAvailable()) {
        const auto = useSleepStore.getState().autoConfig;
        if (auto?.enabled) {
          setTimeout(() => startMotionTracking({ ...auto, enabled: true }).catch(() => {}), 800);
        }
      }
    } catch (_e) { /* the tracker is unavailable (iOS / Expo Go) */  __DEV__ && console.warn('[App] suppressed error', _e); }

    // The weather (the temperature in the widget) is refreshed when the app
    // is opened and every time it comes back to the foreground — the reading
    // itself is reused for four hours.
    refreshWeather();

    // Background handler for notification action buttons (pills + tasks).
    try {
      const Notifications = require('expo-notifications');
      if (typeof Notifications.registerTaskAsync === 'function') {
        Notifications.registerTaskAsync(NOTIFICATION_ACTION_TASK).catch(() => {});
      }
    } catch (_e) { /* notifications unavailable (Expo Go) */  __DEV__ && console.warn('[App] suppressed error', _e); }

    setupNotificationHandler(async (data: Record<string, string>, actionIdentifier?: string, notificationId?: string) => {
      // Keep-in-touch Call button: dial the person the digest names.
      if (actionIdentifier === PEOPLE_ACTION_CALL) {
        const phone = data?.phone;
        if (phone) {
          try {
            await Linking.openURL(`tel:${phone}`);
          } catch (_e) { /* dialer unavailable */ }
        }
        return;
      }
      // Pill-reminder action buttons (Skip / Remind in 30 min) are handled
      // first — they must not also trigger navigation.
      if (actionIdentifier) {
        const handled = await handleMedicationAction(actionIdentifier, data, notificationId);
        if (handled) return;
        const taskHandled = await handleTaskNotificationAction(actionIdentifier, data, notificationId);
        if (taskHandled) return;
        // A Complete/Snooze press is NOT a notification tap: never open
        // the app or navigate for it, even if the task is already gone
        // (handler returned false). Body taps use the DEFAULT action
        // identifier and still route below.
        if (actionIdentifier === TASK_ACTION_COMPLETE || actionIdentifier === TASK_ACTION_SNOOZE) return;
      }

      // Route via an explicit reset state (see notificationNavigation.ts):
      // the destination's parent/list screen is always underneath it, so
      // Back from a notification-opened screen pops to its list instead of
      // bubbling up to the Home tab.
      const tryNavigate = (attempt = 0) => {
        if (!navigationRef.isReady()) {
          if (attempt < 30) setTimeout(() => tryNavigate(attempt + 1), 300);
          return;
        }
        const state = navigationStateForNotificationData(data);
        if (state) {
          navigationRef.dispatch(CommonActions.reset(state as any));
        }
      };
      tryNavigate();
    });

    // The same URL can arrive twice (the `url` event and the activity intent)
    // and the intent stays set while the app lives: route each link once.
    const lastDeepLink = { current: null as string | null };
    const handleDeepLink = (url: string | null) => {
      if (!url) return;
      if (lastDeepLink.current === url) return;
      lastDeepLink.current = url;

      const tryRoute = (attempt = 0) => {
        if (!navigationRef.isReady()) {
          // A cold start can take many seconds (permission gate, auth, store
          // hydration): keep the link pending instead of dropping it and
          // landing on Home. 60 × 500 ms = 30 s.
          if (attempt < 60) setTimeout(() => tryRoute(attempt + 1), 500);
          return;
        }
        const nav = navigationRef as any;
        if (url.includes('task-complete')) {
          // The Stats widget's task circle: mark the task as done and go back
          // to the home screen.
          const id = url.split('task-complete/')[1]?.split('?')[0]?.trim();
          if (id) {
            try {
              const { useTasksStore } = require('./src/modules/tasks/store');
              useTasksStore.getState().toggleTaskCompleted(id);
              ToastAndroid.show('Task completed', ToastAndroid.SHORT);
            } catch (_e) { /* best-effort */  __DEV__ && console.warn('[App] suppressed error', _e); }
          }
          // Reset to Home (not a single goBack — that popped to whatever
          // sat under the current screen, or stayed on Finance/Garage).
          nav.dispatch(CommonActions.reset(tabStackNavigationState('HomeTab', [
            { name: 'MainHome' },
          ]) as any));
        } else if (url.includes('add-expense')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' }, { name: 'AddExpense' },
          ]) as any));
        } else if (url.includes('add-fuel')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('GarageTab', [
            { name: 'GarageDashboard' }, { name: 'AddFuelFill' },
          ]) as any));
        } else if (url.includes('add-task')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('TasksTab', [
            { name: 'TasksDashboard' }, { name: 'AddEditTask' },
          ]) as any));
        } else if (url.includes('task/')) {
          // The Stats widget's task name: open that task (with the Tasks
          // list underneath, so Back returns to it — not Home).
          const id = url.split('task/')[1]?.split('?')[0]?.trim();
          if (id) nav.dispatch(CommonActions.reset(taskDetailNavigationState(id) as any));
        } else if (url.includes('combined-report')) {
          nav.dispatch(CommonActions.reset(moreStackNavigationState('CombinedReport') as any));
        } else if (url.includes('monthly-spend')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' }, { name: 'MonthlySpend' },
          ]) as any));
        } else if (url.includes('credit-cards')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' }, { name: 'CreditCards' },
          ]) as any));
        } else if (url.includes('bank-accounts')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' }, { name: 'BankAccounts' },
          ]) as any));
        } else if (url.includes('sms-inbox')) {
          // A captured-message notification: open that exact review row, and
          // the notice has done its job whether or not the row still exists.
          clearSmsCaptureNotifications();
          const entryId = url.split('entry=')[1]?.split('&')[0]?.trim();
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' },
            { name: 'CardSmsInbox', params: entryId ? { entryId } : undefined },
          ]) as any));
        } else if (url.includes('lent-borrowed')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('FinanceTab', [
            { name: 'FinanceHome' }, { name: 'LentBorrowed' },
          ]) as any));
        } else if (url.includes('tasks')) {
          nav.dispatch(CommonActions.reset(tasksDashboardNavigationState() as any));
        } else if (url.includes('wealth')) {
          nav.dispatch(CommonActions.reset(tabStackNavigationState('InvestmentsTab', [
            { name: 'InvestmentsDashboard' },
          ]) as any));
        } else if (url.includes('sleep')) {
          // Clock + Sleep / Sleep home-screen widgets
          nav.dispatch(CommonActions.reset(moreStackNavigationState('SleepTracker') as any));
        } else if (url.includes('people')) {
          // The daily "keep in touch" digest
          nav.dispatch(CommonActions.reset(moreStackNavigationState('People') as any));
        } else if (url.includes('home')) {
          // The stats widget's long press
          nav.dispatch(CommonActions.reset(tabStackNavigationState('HomeTab', [
            { name: 'MainHome' },
          ]) as any));
        }
      };
      tryRoute();
    };

    Linking.getInitialURL().then(handleDeepLink);
    const linkSub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));

    // Compact home-screen stats widget — refresh on boot and after every
    // foreground sync completes (best-effort; no-ops on iOS/Expo Go).
    // Stores hydrate asynchronously from AsyncStorage, so push once now and
    // again shortly after the persisted state has been restored.
    pushStatsWidget();
    pushSleepWidget();
    const statsRetry = setTimeout(() => {
      pushStatsWidget();
      pushSleepWidget();
    }, 2500);

    // Market data watchdog — one notification per day if Kite/NAV data has
    // not synced since the previous trading day (never on Sat/Sun).
    runMarketSyncWatchdog().catch(() => {});

    // Automatic sleep tracking — re-arm the native tracker when the user has
    // it enabled. The persisted config hydrates a moment after boot, so this
    // runs a little later.
    setTimeout(() => {
      try {
        const cfg = useSleepStore.getState().autoConfig;
        if (cfg?.enabled) startMotionTracking(cfg);
      } catch (_e) { /* best-effort */  __DEV__ && console.warn('[App] suppressed error', _e); }
      // Did last night's sleep get logged? The tracker records all night, but
      // only this check writes the entry into the log — so it runs on every
      // open, whatever screen the user lands on.
      autoSaveLastNight().catch(() => {});
    }, 2500);

    const subscription = AppState.addEventListener('change', (nextState) => {
      const resuming = appState.current.match(/inactive|background/) && nextState === 'active';
      try {
        if (resuming) {
          // A notification tap while the app was alive only updates the
          // activity intent (MainActivity.onNewIntent). If the URL event was
          // emitted before JS could listen, re-read the intent on resume:
          // handleDeepLink routes each link once, so this is never a repeat.
          Linking.getInitialURL().then(handleDeepLink).catch(() => {});
          processSyncQueue()
            .then(() => pushStatsWidget())
            .catch((e) => console.warn('[App] foreground sync failed:', e));
          runMarketSyncWatchdog().catch(() => {});
          // The weather is refreshed every time the app comes back.
          refreshWeather().catch(() => {});
          // The morning check: a night that ended while the app was away is
          // auto-saved now (no-op when it was already).
          autoSaveLastNight().catch(() => {});
          // An hourly cloud backup of the in-progress night — refreshed here too.
          triggerSleepLiveSync();
        }
        if (nextState === 'background') {
          processSyncQueue()
            .then(() => pushStatsWidget())
            .catch((e) => console.warn('[App] background sync failed:', e));
        }
      } catch (e) {
        // One optional foreground job must never break the resume path.
        console.warn('[App] foreground handler failed:', e);
      }

      // Recovery for a blank screen when returning from Android's Recents:
      // if the React Navigation container never became ready (or has no
      // routes) after the resume, put the user back on a known-good screen.
      if (resuming) {
        setTimeout(() => {
          try {
            const nav = navigationRef as any;
            if (!nav.isReady?.()) {
              nav.reset?.({ index: 0, routes: [{ name: 'MainTabs' }] });
              return;
            }
            const state = nav.getRootState?.();
            if (!state || !Array.isArray(state.routes) || state.routes.length === 0) {
              nav.reset?.({ index: 0, routes: [{ name: 'MainTabs' }] });
            }
          } catch (e) { console.warn('[App] resume recovery failed:', e); }
        }, 500);
      }
      appState.current = nextState;
    });

    return () => {
      clearTimeout(statsRetry);
      subscription.remove();
      linkSub.remove();
    };
  }, []);

  return (
    <RootErrorBoundary>
      <AuthProvider>
        {/* Launch loading overlay — covers the auth check and the app boot */}
        <LoadingBoundary>
          <LoadingScreen />
        </LoadingBoundary>
        <HoldConfirmHost />
        <AuthGate>
          {/* initialWindowMetrics gives correct insets on the first frame
              (no content-under-status-bar flash before the provider measures). */}
          <SafeAreaProvider initialMetrics={initialWindowMetrics}>
            <NavigationContainer ref={navigationRef} theme={navigationTheme}>
              <StatusBar style={IS_LIGHT ? 'dark' : 'light'} />
              <RestorePrompt />
              <RootNavigator />
              <DrawerMenu />
              <AssistantFab />
            </NavigationContainer>
          </SafeAreaProvider>
        </AuthGate>
      </AuthProvider>
    </RootErrorBoundary>
  );
}
