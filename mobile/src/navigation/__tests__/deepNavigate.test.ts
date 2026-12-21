/**
 * deepNavigate builders — regression tests for the "Back from Monthly Spend
 * lands on Home" bug.
 *
 * Root cause: a nested navigate to an unmounted tab stack creates a partial
 * state containing ONLY the target route, so Back bubbles to the tab bar and
 * jumps to the Home tab. The builders here always emit the full chain
 * [tabRoot, target] so Back pops to the tab root.
 */
import {
  buildStateForMoreScreen,
  buildStateForMoreScreenFromOrigin,
  buildStateForTabScreen,
  TAB_ORDER,
  TAB_ROOTS,
} from '../deepNavigate';

const tabRoute = (state: any, tab: string) =>
  state.routes[0].state.routes.find((r: any) => r.name === tab);
const stackNames = (route: any) => route.state.routes.map((r: any) => r.name);
const monthlySpendState = (current: any) => buildStateForTabScreen(current, 'FinanceTab', 'MonthlySpend');

describe('buildStateForTabScreen', () => {
  it('cold start (no current state): MonthlySpend has FinanceHome underneath', () => {
    const state = buildStateForTabScreen(undefined, 'FinanceTab', 'MonthlySpend');
    expect(state.index).toBe(0);
    expect(state.routes.map((r: any) => r.name)).toEqual(['MainTabs']);
    expect(state.routes[0].state.index).toBe(TAB_ORDER.indexOf('FinanceTab'));
    const finance = tabRoute(state, 'FinanceTab');
    expect(stackNames(finance)).toEqual(['FinanceHome', 'MonthlySpend']);
    expect(finance.state.index).toBe(1);
  });

  it('every tab target gets its root underneath', () => {
    const cases: Array<[string, string]> = [
      ['FinanceTab', 'CreditCards'],
      ['FinanceTab', 'AddExpense'],
      ['GarageTab', 'EditFuelFill'],
      ['GarageTab', 'AddFuelFill'],
      ['TasksTab', 'TaskDetail'],
      ['TasksTab', 'AddEditTask'],
      ['InvestmentsTab', 'InvestmentsDashboard'],
    ];
    for (const [tab, screen] of cases) {
      const state = buildStateForTabScreen(undefined, tab as any, screen);
      const route = tabRoute(state, tab);
      const names = stackNames(route);
      expect(names[0]).toBe(TAB_ROOTS[tab as keyof typeof TAB_ROOTS]);
      expect(names[names.length - 1]).toBe(screen);
      expect(route.state.index).toBe(names.length - 1);
      expect(state.routes[0].state.index).toBe(TAB_ORDER.indexOf(tab as any));
    }
  });

  it('screen == tab root collapses to just the root (no duplicate)', () => {
    const state = buildStateForTabScreen(undefined, 'TasksTab', 'TasksDashboard');
    const tasks = tabRoute(state, 'TasksTab');
    expect(stackNames(tasks)).toEqual(['TasksDashboard']);
    expect(tasks.state.index).toBe(0);
  });

  it('omitted screen just opens the tab root', () => {
    const state = buildStateForTabScreen(undefined, 'HomeTab');
    expect(stackNames(tabRoute(state, 'HomeTab'))).toEqual(['MainHome']);
  });

  it('params land on the target route only', () => {
    const state = buildStateForTabScreen(undefined, 'TasksTab', 'TaskDetail', { taskId: 't1' });
    const tasks = tabRoute(state, 'TasksTab');
    expect(tasks.state.routes[0].params).toBeUndefined();
    expect(tasks.state.routes[1].params).toEqual({ taskId: 't1' });
  });

  it('unmounted tab (partial nested state undefined) still gets parent underneath', () => {
    // Shape produced by a cold boot: FinanceTab route exists, no nested state.
    const current: any = {
      index: 0,
      routes: [
        {
          key: 'MainTabs-x',
          name: 'MainTabs',
          state: {
            index: 0,
            routes: TAB_ORDER.map((name) => ({ key: `${name}-x`, name })),
          },
        },
      ],
    };
    const state = monthlySpendState(current);
    expect(stackNames(tabRoute(state, 'FinanceTab'))).toEqual(['FinanceHome', 'MonthlySpend']);
  });

  it('preserves other tabs\u2019 existing stacks and keys', () => {
    const tasksStack = {
      index: 1,
      routes: [
        { key: 'TasksDashboard-a', name: 'TasksDashboard' },
        { key: 'TaskDetail-b', name: 'TaskDetail', params: { taskId: 't9' } },
      ],
    };
    const current: any = {
      index: 0,
      routes: [
        {
          key: 'MainTabs-x',
          name: 'MainTabs',
          state: {
            index: 3,
            routes: TAB_ORDER.map((name) => ({
              key: `${name}-x`,
              name,
              ...(name === 'TasksTab' ? { state: tasksStack } : {}),
            })),
          },
        },
      ],
    };
    const state = monthlySpendState(current);
    const tasks = tabRoute(state, 'TasksTab');
    expect(tasks.state).toEqual(tasksStack);
    expect(tabRoute(state, 'FinanceTab').key).toBe('FinanceTab-x');
    expect(stackNames(tabRoute(state, 'FinanceTab'))).toEqual(['FinanceHome', 'MonthlySpend']);
  });

  it('drops MoreStack/Notifications from the root (external jump semantics)', () => {
    const current: any = {
      index: 1,
      routes: [
        { key: 'MainTabs-x', name: 'MainTabs', state: { index: 0, routes: TAB_ORDER.map((name) => ({ key: `${name}-x`, name })) } },
        { key: 'MoreStack-x', name: 'MoreStack', state: { index: 0, routes: [{ key: 'MoreMenu-x', name: 'MoreMenu' }] } },
      ],
    };
    const state = monthlySpendState(current);
    expect(state.routes).toHaveLength(1);
    expect(state.routes[0].name).toBe('MainTabs');
  });

  it('rebuilds tab history when jumping FROM Home to another tab (Back must not exit the app)', () => {
    // Live state while sitting on Home: hydrated (stale:false) with
    // history=[HomeTab] only. Cloning it verbatim and retargeting the
    // index to Tasks made TabRouter accept index=Tasks + history=[Home]
    // — Back at the Tasks root then declined everywhere and Android
    // exited the app ("Back in Tasks closes the app").
    const homeKey = 'HomeTab-live';
    const tasksKey = 'TasksTab-live';
    const current: any = {
      index: 0,
      routes: [
        {
          key: 'MainTabs-live',
          name: 'MainTabs',
          state: {
            index: 0,
            stale: false,
            history: [{ type: 'route', key: homeKey }],
            routes: TAB_ORDER.map((name) => ({
              key: name === 'HomeTab' ? homeKey : name === 'TasksTab' ? tasksKey : `${name}-live`,
              name,
            })),
          },
        },
      ],
    };
    const state = buildStateForTabScreen(current, 'TasksTab', 'TasksDashboard');
    const tabs = state.routes[0].state;
    expect(tabs.index).toBe(TAB_ORDER.indexOf('TasksTab'));
    expect(tabs.history).toEqual([
      { type: 'route', key: homeKey },
      { type: 'route', key: tasksKey },
    ]);
  });

  it('history collapses to [HomeTab] when the target IS Home', () => {
    const current: any = {
      index: 0,
      routes: [
        {
          key: 'MainTabs-live',
          name: 'MainTabs',
          state: {
            index: 3,
            stale: false,
            history: [
              { type: 'route', key: 'HomeTab-live' },
              { type: 'route', key: 'TasksTab-live' },
            ],
            routes: TAB_ORDER.map((name) => ({ key: `${name}-live`, name })),
          },
        },
      ],
    };
    const state = buildStateForTabScreen(current, 'HomeTab');
    expect(state.routes[0].state.history).toEqual([{ type: 'route', key: 'HomeTab-live' }]);
  });

  it('SleepTracker sits on MainHome in the Home tab (Back must not land on MoreMenu)', () => {
    // Regression: the Home sleep card deep-linked into the MoreStack, so
    // Back from Sleep traversed to MoreMenu. Sleep now also lives in the
    // HomeStack and Home entry points route there (same fix as habits).
    const state = buildStateForTabScreen(undefined, 'HomeTab', 'SleepTracker');
    expect(state.routes.map((r: any) => r.name)).toEqual(['MainTabs']);
    const home = tabRoute(state, 'HomeTab');
    expect(stackNames(home)).toEqual(['MainHome', 'SleepTracker']);
    expect(home.state.index).toBe(1);
    const history = buildStateForTabScreen(undefined, 'HomeTab', 'SleepHistory');
    expect(stackNames(tabRoute(history, 'HomeTab'))).toEqual(['MainHome', 'SleepHistory']);
  });

  it('route keys are unique within the built state', () => {
    const state = buildStateForTabScreen(undefined, 'FinanceTab', 'MonthlySpend');
    const keys: string[] = [];
    const walk = (s: any) => {
      for (const r of s.routes ?? []) {
        keys.push(r.key);
        if (r.state) walk(r.state);
      }
    };
    walk(state);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('buildStateForMoreScreen', () => {
  it('cold start: target sits on MoreMenu, MainTabs underneath', () => {
    const state = buildStateForMoreScreen(undefined, 'RoutineEssentials', { essentialId: 'e1' });
    expect(state.index).toBe(1);
    expect(state.routes.map((r: any) => r.name)).toEqual(['MainTabs', 'MoreStack']);
    const more = state.routes[1];
    expect(more.state.routes.map((r: any) => r.name)).toEqual(['MoreMenu', 'RoutineEssentials']);
    expect(more.state.routes[1].params).toEqual({ essentialId: 'e1' });
    expect(more.state.index).toBe(1);
  });

  it('MoreMenu itself collapses to a single route', () => {
    const state = buildStateForMoreScreen(undefined, 'MoreMenu');
    const more = state.routes[1];
    expect(more.state.routes.map((r: any) => r.name)).toEqual(['MoreMenu']);
    expect(more.state.index).toBe(0);
  });

  it('preserves the focused tab selection underneath', () => {
    const current: any = {
      index: 0,
      routes: [
        {
          key: 'MainTabs-x',
          name: 'MainTabs',
          state: { index: 2, routes: TAB_ORDER.map((name) => ({ key: `${name}-x`, name })) },
        },
      ],
    };
    const state = buildStateForMoreScreen(current, 'BuyList');
    expect(state.routes[0].state.index).toBe(2);
  });
});

describe('buildStateForMoreScreenFromOrigin', () => {
  const tabState = (focusedTab: string) => ({
    index: 0,
    routes: [
      {
        key: 'MainTabs-live',
        name: 'MainTabs',
        state: {
          index: TAB_ORDER.indexOf(focusedTab as any),
          routes: TAB_ORDER.map((name) => ({ key: `${name}-live`, name })),
        },
      },
    ],
  });

  it('from a tab screen: target is the ONLY More route (Back pops to the tab, not MoreMenu)', () => {
    const state = buildStateForMoreScreenFromOrigin(tabState('FinanceTab'), 'MealLogger');
    expect(state.index).toBe(1);
    expect(state.routes.map((r: any) => r.name)).toEqual(['MainTabs', 'MoreStack']);
    const more = state.routes[1];
    expect(more.state.routes.map((r: any) => r.name)).toEqual(['MealLogger']);
    expect(more.state.index).toBe(0);
    // The tab you came from stays focused underneath.
    expect(state.routes[0].state.index).toBe(TAB_ORDER.indexOf('FinanceTab'));
  });

  it('from inside the More stack: pushes on top of the live chain, preserving keys', () => {
    const current: any = {
      index: 1,
      routes: [
        tabState('HomeTab').routes[0],
        {
          key: 'MoreStack-live',
          name: 'MoreStack',
          state: {
            index: 1,
            routes: [
              { key: 'MoreMenu-live', name: 'MoreMenu' },
              { key: 'MealLogger-live', name: 'MealLogger' },
            ],
          },
        },
      ],
    };
    const state = buildStateForMoreScreenFromOrigin(current, 'WeeklyDiary');
    const more = state.routes[1];
    expect(more.key).toBe('MoreStack-live');
    expect(more.state.routes.map((r: any) => r.name)).toEqual(['MoreMenu', 'MealLogger', 'WeeklyDiary']);
    expect(more.state.routes[1].key).toBe('MealLogger-live');
    expect(more.state.index).toBe(2);
  });

  it('re-selecting the screen already on top keeps a single route', () => {
    const current: any = {
      index: 1,
      routes: [
        tabState('HomeTab').routes[0],
        {
          key: 'MoreStack-live',
          name: 'MoreStack',
          state: { index: 0, routes: [{ key: 'MealLogger-live', name: 'MealLogger' }] },
        },
      ],
    };
    const state = buildStateForMoreScreenFromOrigin(current, 'MealLogger');
    expect(state.routes[1].state.routes.map((r: any) => r.name)).toEqual(['MealLogger']);
  });
});
