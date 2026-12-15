/**
 * deepNavigate — cross-navigator navigation with an explicit parent chain.
 *
 * WHY: a plain nested navigate like
 *   navigate('MainTabs', { screen: 'FinanceTab', params: { screen: 'MonthlySpend' } })
 * creates a PARTIAL state for a tab stack that has never been mounted:
 * MonthlySpend becomes the ONLY route in the Finance stack (index 0, no
 * FinanceHome underneath). The screen's Back button then bubbles to the tab
 * navigator, whose default back behaviour jumps to the Home tab — the user
 * lands on Home instead of Finance. (Verified empirically: after the nested
 * navigate the Finance stack is `{index:0, routes:[MonthlySpend]}`.)
 *
 * FIX: for every cross-navigator jump (widget deep links, notification taps,
 * assistant "View", drawer, cross-tab shortcuts), reset the root state with
 * the full intended chain: [tabRoot, ...parents, target]. Back then pops to
 * the tab's home screen exactly like an in-tab push would. Other tabs'
 * existing stacks are preserved from the current state when available.
 *
 * Pure builders (`buildStateForTabScreen` / `buildStateForMoreScreen`) are
 * exported for unit tests; the `navigateTo*` wrappers dispatch via
 * navigationRef and no-op (return false) when the container isn't ready.
 */
import { CommonActions } from '@react-navigation/native';
import { navigationRef } from './navigationRef';

export const TAB_ORDER = ['HomeTab', 'FinanceTab', 'GarageTab', 'TasksTab', 'InvestmentsTab'] as const;
export type TabName = (typeof TAB_ORDER)[number];

/** Root screen of each tab's stack — the screen Back should land on. */
export const TAB_ROOTS: Record<TabName, string> = {
  HomeTab: 'MainHome',
  FinanceTab: 'FinanceHome',
  GarageTab: 'GarageDashboard',
  TasksTab: 'TasksDashboard',
  InvestmentsTab: 'InvestmentsDashboard',
};

type ChainItem = { name: string; params?: Record<string, any> };

let keyCounter = 0;
const mkKey = (name: string) => `${name}-deep${++keyCounter}-${Date.now().toString(36)}`;

const routeFrom = (item: ChainItem) => ({
  key: mkKey(item.name),
  name: item.name,
  ...(item.params && Object.keys(item.params).length ? { params: item.params } : {}),
});

const stackStateFromChain = (chain: ChainItem[]) => ({
  index: chain.length - 1,
  routes: chain.map(routeFrom),
});

function cloneState(state: any): any {
  if (!state) return undefined;
  try {
    return JSON.parse(JSON.stringify(state));
  } catch {
    return undefined;
  }
}

/**
 * Find (or synthesize) the MainTabs route inside a root state. Existing tab
 * routes + their nested stacks are preserved; missing tabs are appended in
 * canonical order so the tab router always sees the full route set.
 */
function ensureTabsRoute(currentState: any): any {
  const cloned = cloneState(currentState);
  const existing = cloned?.routes?.find((r: any) => r.name === 'MainTabs');
  if (!existing?.state?.routes?.length) {
    return {
      key: mkKey('MainTabs'),
      name: 'MainTabs',
      state: {
        index: 0,
        routes: TAB_ORDER.map((name) => ({ key: mkKey(name), name })),
      },
    };
  }
  const byName = new Map<string, any>(existing.state.routes.map((r: any) => [r.name, r]));
  existing.state.routes = TAB_ORDER.map(
    (name) => byName.get(name) ?? { key: mkKey(name), name }
  );
  if (typeof existing.state.index !== 'number' || existing.state.index < 0 || existing.state.index >= TAB_ORDER.length) {
    existing.state.index = 0;
  }
  return existing;
}

/**
 * Root state variant: MainTabs focused on `tabName`, whose stack is exactly
 * [tabRoot, target?] — so Back from the target lands on the tab root.
 * `screen` may be omitted (or equal the root) to just open the tab root.
 * An explicit multi-step chain can be passed instead of screen/params.
 */
export function buildStateForTabScreen(
  currentState: any,
  tabName: TabName,
  screen?: string,
  params?: Record<string, any>
): any {
  const tabsRoute = ensureTabsRoute(currentState);
  const root = TAB_ROOTS[tabName];
  const chain: ChainItem[] = [{ name: root }];
  if (screen && screen !== root) {
    chain.push({ name: screen, params });
  } else if (screen === root && params) {
    chain[0] = { name: root, params };
  }
  const tabIndex = TAB_ORDER.indexOf(tabName);
  tabsRoute.state.index = tabIndex >= 0 ? tabIndex : 0;
  // Rebuild tab history to match the new index (firstRoute semantics:
  // [HomeTab] at Home, [HomeTab, target] elsewhere). The cloned live
  // state carries history=[HomeTab] + stale:false when jumping FROM
  // Home, and TabRouter returns such state verbatim without rebuilding
  // history — so Back at the target tab root found history.length===1,
  // declined, and Android exited the app (Tasks-via-Home-card repro).
  tabsRoute.state.history =
    tabsRoute.state.index === 0
      ? [{ type: 'route', key: tabsRoute.state.routes[0].key }]
      : [
          { type: 'route', key: tabsRoute.state.routes[0].key },
          { type: 'route', key: tabsRoute.state.routes[tabsRoute.state.index].key },
        ];
  const tabRoute = tabsRoute.state.routes[tabsRoute.state.index];
  // Clear any stale nested params (e.g. {screen, params} left by an earlier
  // nested navigate) so they can't be reinterpreted against the new state.
  delete tabRoute.params;
  tabRoute.state = stackStateFromChain(chain);
  return { index: 0, routes: [tabsRoute] };
}

/**
 * Root state variant: MainTabs underneath (tab selection preserved), with
 * MoreStack on top containing [MoreMenu, target?]. Back from the target
 * lands on MoreMenu; Back again returns to whichever tab was focused.
 */
export function buildStateForMoreScreen(
  currentState: any,
  screen?: string,
  params?: Record<string, any>
): any {
  const tabsRoute = ensureTabsRoute(currentState);
  const chain: ChainItem[] = [{ name: 'MoreMenu' }];
  if (screen && screen !== 'MoreMenu') {
    chain.push({ name: screen, params });
  } else if (screen === 'MoreMenu' && params) {
    chain[0] = { name: 'MoreMenu', params };
  }
  const moreRoute = {
    key: mkKey('MoreStack'),
    name: 'MoreStack',
    state: stackStateFromChain(chain),
  };
  return { index: 1, routes: [tabsRoute, moreRoute] };
}

/**
 * Root state variant used by the drawer: Back must return to whatever was on
 * screen when the drawer was opened, never to the More menu.
 *
 * - From a tab screen: the target is the ONLY route in MoreStack, so Back
 *   pops the whole MoreStack and reveals the preserved tab stack underneath.
 * - From inside the MoreStack: the live More chain is kept (same route keys,
 *   so nothing remounts) and the target is pushed on top, so Back pops to the
 *   previous More screen.
 * Re-selecting the screen already on top keeps a single route.
 */
export function buildStateForMoreScreenFromOrigin(
  currentState: any,
  screen: string,
  params?: Record<string, any>
): any {
  const tabsRoute = ensureTabsRoute(currentState);
  const cloned = cloneState(currentState);
  const existingMore = cloned?.routes?.find((r: any) => r.name === 'MoreStack');
  const chain: any[] = existingMore?.state?.routes?.length ? existingMore.state.routes : [];
  const last = chain[chain.length - 1];
  if (last?.name === screen) {
    if (params) last.params = { ...(last.params ?? {}), ...params };
  } else {
    chain.push(routeFrom({ name: screen, params }));
  }
  const moreRoute = existingMore ?? { key: mkKey('MoreStack'), name: 'MoreStack' };
  moreRoute.state = { index: chain.length - 1, routes: chain };
  return { index: 1, routes: [tabsRoute, moreRoute] };
}

function currentRootState(): any {
  try {
    if (!navigationRef.isReady()) return undefined;
    return navigationRef.getRootState();
  } catch {
    return undefined;
  }
}

function dispatchReset(state: any): boolean {
  try {
    (navigationRef as any).dispatch(CommonActions.reset(state));
    return true;
  } catch {
    return false;
  }
}

/** Jump to a screen inside a tab's stack with its tab root underneath. */
export function navigateToTabScreen(
  tabName: TabName,
  screen?: string,
  params?: Record<string, any>
): boolean {
  return dispatchReset(buildStateForTabScreen(currentRootState(), tabName, screen, params));
}

/** Jump to a MoreStack screen with MoreMenu underneath. */
export function navigateToMoreScreen(screen?: string, params?: Record<string, any>): boolean {
  return dispatchReset(buildStateForMoreScreen(currentRootState(), screen, params));
}

/**
 * Drawer jump: open a MoreStack screen with Back returning to the screen the
 * drawer was opened from (see buildStateForMoreScreenFromOrigin).
 */
export function navigateToMoreScreenFromOrigin(screen: string, params?: Record<string, any>): boolean {
  return dispatchReset(buildStateForMoreScreenFromOrigin(currentRootState(), screen, params));
}
