/**
 * notificationNavigation — deterministic navigation states for notification
 * taps and widget deep links.
 *
 * A plain nested `navigate('MainTabs', { screen: 'TasksTab', params: ... })`
 * is unreliable for these cold paths: when the target tab has never been
 * visited its inner stack may end up containing only the detail screen, so
 * Back from it bubbles up to the tab navigator and lands on Home (and when
 * the app was launched by the tap, the event can be lost entirely — see
 * pushNotifications.ts). Building a complete reset state fixes both: the
 * tab's root screen is always underneath the detail screen, so Back pops
 * detail → list exactly like in-app navigation.
 */

export interface ResetRoute {
  name: string;
  params?: Record<string, unknown>;
  state?: ResetState;
}

export interface ResetState {
  index: number;
  routes: ResetRoute[];
}

type StackRoute = { name: string; params?: Record<string, unknown> };

const TAB_ROOTS: Array<{ tab: string; root: string }> = [
  { tab: 'HomeTab', root: 'MainHome' },
  { tab: 'FinanceTab', root: 'FinanceHome' },
  { tab: 'GarageTab', root: 'GarageDashboard' },
  { tab: 'TasksTab', root: 'TasksDashboard' },
  { tab: 'InvestmentsTab', root: 'InvestmentsDashboard' },
];

/** MainTabs route with `tab` focused and its inner stack set to `routes`. */
function mainTabsRoute(tab: string, routes?: StackRoute[]): ResetRoute {
  const focusedIndex = TAB_ROOTS.findIndex((t) => t.tab === tab);
  return {
    name: 'MainTabs',
    state: {
      index: focusedIndex >= 0 ? focusedIndex : 0,
      routes: TAB_ROOTS.map(({ tab: tabName, root }) => {
        if (tabName === tab && routes && routes.length > 0) {
          return {
            name: tabName,
            state: { index: routes.length - 1, routes },
          };
        }
        return {
          name: tabName,
          state: { index: 0, routes: [{ name: root }] },
        };
      }),
    },
  };
}

/** Root-stack reset state for a tab stack (e.g. TasksTab → TaskDetail). */
export function tabStackNavigationState(tab: string, routes: StackRoute[]): ResetState {
  return { index: 0, routes: [mainTabsRoute(tab, routes)] };
}

/** Root-stack reset state for a MoreStack screen (MoreMenu stays underneath). */
export function moreStackNavigationState(screen: string, params?: Record<string, unknown>): ResetState {
  return {
    index: 1,
    routes: [
      mainTabsRoute('HomeTab'),
      {
        name: 'MoreStack',
        state: {
          index: 1,
          routes: [{ name: 'MoreMenu' }, { name: screen, ...(params && Object.keys(params).length ? { params } : {}) }],
        },
      },
    ],
  };
}

export function tasksDashboardNavigationState(): ResetState {
  return tabStackNavigationState('TasksTab', [{ name: 'TasksDashboard' }]);
}

export function taskDetailNavigationState(taskId: string): ResetState {
  return tabStackNavigationState('TasksTab', [
    { name: 'TasksDashboard' },
    { name: 'TaskDetail', params: { taskId } },
  ]);
}

/** Screens that live in the MoreStack (RootStack → MoreStack, not a tab). */
const MORE_STACK_SCREENS = new Set([
  'MealLogger',
  'DailyReport',
  'BuyList',
  'GroceryList',
  'Offers',
  'PillReminder',
  'CombinedReport',
  'People',
  'RoutineEssentials',
]);

/** Tab-stack destinations: screen → { tab, routes under it (root first) }. */
const TAB_DESTINATIONS: Record<string, { tab: string; routes: StackRoute[] }> = {
  LentBorrowed: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'LentBorrowed' }] },
  FixedExpenses: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'FixedExpenses' }] },
  WeeklyReview: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'WeeklyReview' }] },
  CashFlowForecast: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'CashFlowForecast' }] },
  AddExpense: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'AddExpense' }] },
  MonthlySpend: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'MonthlySpend' }] },
  CreditCards: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'CreditCards' }] },
  PayzappWallet: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'PayzappWallet' }] },
  HabitTracker: { tab: 'HomeTab', routes: [{ name: 'MainHome' }, { name: 'HabitTracker' }] },
  // Sleep lives in HomeStack too, so Back from a sleep notification pops
  // to MainHome — not to MoreMenu (same fix as HabitTracker).
  SleepTracker: { tab: 'HomeTab', routes: [{ name: 'MainHome' }, { name: 'SleepTracker' }] },
  SleepHistory: {
    tab: 'HomeTab',
    routes: [{ name: 'MainHome' }, { name: 'SleepTracker' }, { name: 'SleepHistory' }],
  },
  BankAccounts: { tab: 'FinanceTab', routes: [{ name: 'FinanceHome' }, { name: 'BankAccounts' }] },
  AllMaintenance: { tab: 'GarageTab', routes: [{ name: 'GarageDashboard' }, { name: 'AllMaintenance' }] },
  AddFuelFill: { tab: 'GarageTab', routes: [{ name: 'GarageDashboard' }, { name: 'AddFuelFill' }] },
  InvestmentsDashboard: { tab: 'InvestmentsTab', routes: [{ name: 'InvestmentsDashboard' }] },
  IpoTracker: { tab: 'InvestmentsTab', routes: [{ name: 'InvestmentsDashboard' }, { name: 'IpoTracker' }] },
  MainHome: { tab: 'HomeTab', routes: [{ name: 'MainHome' }] },
};

/**
 * Maps a tapped notification's `data` payload to a reset state, or null when
 * the payload carries no navigable destination. Every screen the scheduler
 * in notificationService.ts (and friends) puts in `data.screen` is covered.
 */
export function navigationStateForNotificationData(
  data: Record<string, unknown> | null | undefined,
): ResetState | null {
  if (!data || typeof data !== 'object') return null;

  if (data.type === 'PORTFOLIO_REPORT') {
    return tabStackNavigationState('InvestmentsTab', [{ name: 'InvestmentsDashboard' }]);
  }

  const screen = typeof data.screen === 'string' ? data.screen : '';
  if (!screen) return null;

  if (screen === 'TaskDetail') {
    const taskId = typeof data.taskId === 'string' && data.taskId ? data.taskId : null;
    return taskId ? taskDetailNavigationState(taskId) : tasksDashboardNavigationState();
  }

  if (screen === 'CardSmsInbox') {
    // Captured SMS/email notification: the entry id opens its review row.
    const entryId = typeof data.entryId === 'string' && data.entryId ? data.entryId : undefined;
    return tabStackNavigationState('FinanceTab', [
      { name: 'FinanceHome' },
      { name: 'CardSmsInbox', ...(entryId ? { params: { entryId } } : {}) },
    ]);
  }

  if (screen === 'CreditCardDetail') {
    const cardId = typeof data.cardId === 'string' && data.cardId ? data.cardId : null;
    return cardId
      ? tabStackNavigationState('FinanceTab', [
          { name: 'FinanceHome' },
          { name: 'CreditCards' },
          { name: 'CreditCardDetail', params: { cardId } },
        ])
      : tabStackNavigationState('FinanceTab', [{ name: 'FinanceHome' }, { name: 'CreditCards' }]);
  }

  const tabDestination = TAB_DESTINATIONS[screen];
  if (tabDestination) {
    return tabStackNavigationState(tabDestination.tab, tabDestination.routes);
  }

  if (MORE_STACK_SCREENS.has(screen)) {
    // Forward the deep-link param the screen reads (RoutineEssentials
    // opens the tapped item's sheet from essentialId).
    const params: Record<string, unknown> = {};
    if (screen === 'RoutineEssentials' && typeof data.essentialId === 'string' && data.essentialId) {
      params.essentialId = data.essentialId;
    }
    return moreStackNavigationState(screen, params);
  }

  return null;
}
