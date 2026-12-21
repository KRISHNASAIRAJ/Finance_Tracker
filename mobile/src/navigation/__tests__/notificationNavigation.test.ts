/**
 * notificationNavigation — notification taps and widget deep links must land
 * on their destination with the parent/list screen underneath it, so Back
 * pops to the list instead of bubbling up to the Home tab.
 */
import {
  navigationStateForNotificationData,
  tabStackNavigationState,
  taskDetailNavigationState,
  tasksDashboardNavigationState,
} from '../notificationNavigation';

const TAB_INDEX: Record<string, number> = {
  HomeTab: 0,
  FinanceTab: 1,
  GarageTab: 2,
  TasksTab: 3,
  InvestmentsTab: 4,
};

/** Drills MainTabs → focused tab and returns that tab's stack routes. */
function focusedTab(state: any, tab: string): any[] {
  expect(state.routes).toHaveLength(1);
  const mainTabs = state.routes[0];
  expect(mainTabs.name).toBe('MainTabs');
  expect(mainTabs.state.routes).toHaveLength(5);
  expect(mainTabs.state.index).toBe(TAB_INDEX[tab]);
  const focused = mainTabs.state.routes[TAB_INDEX[tab]];
  expect(focused.name).toBe(tab);
  return focused.state.routes;
}

describe('navigationStateForNotificationData', () => {
  it('opens TaskDetail over TasksDashboard in the Tasks tab', () => {
    const state = navigationStateForNotificationData({ screen: 'TaskDetail', taskId: 't1' });
    expect(state).not.toBeNull();
    expect(focusedTab(state, 'TasksTab')).toEqual([
      { name: 'TasksDashboard' },
      { name: 'TaskDetail', params: { taskId: 't1' } },
    ]);
  });

  it('falls back to the Tasks list when TaskDetail has no taskId', () => {
    const state = navigationStateForNotificationData({ screen: 'TaskDetail' });
    expect(focusedTab(state, 'TasksTab')).toEqual([{ name: 'TasksDashboard' }]);
  });

  it('opens finance detail screens over FinanceHome', () => {
    for (const screen of ['LentBorrowed', 'FixedExpenses', 'WeeklyReview', 'CashFlowForecast']) {
      const state = navigationStateForNotificationData({ screen });
      expect(focusedTab(state, 'FinanceTab')).toEqual([
        { name: 'FinanceHome' },
        { name: screen },
      ]);
    }
  });

  it('opens garage and wealth destinations in their tabs', () => {
    expect(focusedTab(navigationStateForNotificationData({ screen: 'AllMaintenance' }), 'GarageTab')).toEqual([
      { name: 'GarageDashboard' },
      { name: 'AllMaintenance' },
    ]);
    expect(
      focusedTab(navigationStateForNotificationData({ screen: 'InvestmentsDashboard' }), 'InvestmentsTab'),
    ).toEqual([{ name: 'InvestmentsDashboard' }]);
    expect(focusedTab(navigationStateForNotificationData({ type: 'PORTFOLIO_REPORT' }), 'InvestmentsTab')).toEqual([
      { name: 'InvestmentsDashboard' },
    ]);
  });

  it('routes MainHome to the Home tab', () => {
    const state = navigationStateForNotificationData({ screen: 'MainHome' });
    expect(focusedTab(state, 'HomeTab')).toEqual([{ name: 'MainHome' }]);
  });

  it('opens MoreStack screens over MoreMenu on the root stack', () => {
    for (const screen of ['MealLogger', 'PillReminder', 'Offers', 'BuyList']) {
      const state: any = navigationStateForNotificationData({ screen });
      expect(state.index).toBe(1);
      expect(state.routes[0].name).toBe('MainTabs');
      expect(state.routes[1].name).toBe('MoreStack');
      expect(state.routes[1].state.routes).toEqual([{ name: 'MoreMenu' }, { name: screen }]);
    }
  });

  it('opens sleep screens in the Home tab so Back lands on Home', () => {
    // Regression: Sleep used to be MoreStack-only, so Back from a sleep
    // notification (or the Home sleep card) landed on MoreMenu.
    expect(focusedTab(navigationStateForNotificationData({ screen: 'SleepTracker' }), 'HomeTab')).toEqual([
      { name: 'MainHome' },
      { name: 'SleepTracker' },
    ]);
    expect(focusedTab(navigationStateForNotificationData({ screen: 'SleepHistory' }), 'HomeTab')).toEqual([
      { name: 'MainHome' },
      { name: 'SleepTracker' },
      { name: 'SleepHistory' },
    ]);
  });

  it('returns null for payloads without a navigable destination', () => {
    expect(navigationStateForNotificationData(null)).toBeNull();
    expect(navigationStateForNotificationData(undefined)).toBeNull();
    expect(navigationStateForNotificationData({})).toBeNull();
    expect(navigationStateForNotificationData({ screen: 'NoSuchScreen' })).toBeNull();
    expect(navigationStateForNotificationData({ dedupKey: 'x' })).toBeNull();
  });
});

describe('task back-stack states', () => {
  it('taskDetailNavigationState keeps TasksDashboard underneath', () => {
    expect(focusedTab(taskDetailNavigationState('abc'), 'TasksTab')).toEqual([
      { name: 'TasksDashboard' },
      { name: 'TaskDetail', params: { taskId: 'abc' } },
    ]);
  });

  it('tasksDashboardNavigationState is the bare Tasks list', () => {
    expect(focusedTab(tasksDashboardNavigationState(), 'TasksTab')).toEqual([
      { name: 'TasksDashboard' },
    ]);
  });

  it('tabStackNavigationState focuses the requested tab stack', () => {
    const state = tabStackNavigationState('FinanceTab', [
      { name: 'FinanceHome' },
      { name: 'AddExpense' },
    ]);
    expect(focusedTab(state, 'FinanceTab')).toEqual([
      { name: 'FinanceHome' },
      { name: 'AddExpense' },
    ]);
  });
});
