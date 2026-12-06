/**
 * pushNotifications — cold-start taps and dedupe.
 *
 * When the app is killed and a notification is tapped, Android launches the
 * app but the response listener registers too late to see the tap, so the
 * app used to land on Home. setupNotificationHandler must also consume
 * getLastNotificationResponseAsync(), and must never hand the same response
 * to the tap handler twice (within a session or across cold starts, where
 * getLastNotificationResponseAsync keeps replaying the launching tap).
 */
jest.mock('expo-notifications', () => {
  const listeners: any[] = [];
  return {
    __listeners: listeners,
    setNotificationHandler: jest.fn(),
    getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
    getExpoPushTokenAsync: jest.fn(async () => ({ data: 'mock-token' })),
    getLastNotificationResponseAsync: jest.fn(async () => null),
    addNotificationResponseReceivedListener: jest.fn((cb: any) => {
      listeners.push(cb);
      return { remove: jest.fn() };
    }),
  };
});

import AsyncStorage from '@react-native-async-storage/async-storage';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const EXPO: any = require('expo-notifications');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setupNotificationHandler } = require('../pushNotifications');

const HANDLED_KEY = 'meridian-handled-notification-ids';

function response(identifier: string, data: Record<string, string>) {
  return {
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    notification: { request: { identifier, content: { data } } },
  };
}

async function flush(times = 6) {
  for (let i = 0; i < times; i++) {
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function setup(onTap = jest.fn()) {
  EXPO.getLastNotificationResponseAsync.mockResolvedValue(null);
  EXPO.__listeners.length = 0;
  setupNotificationHandler(onTap);
  await flush();
  return onTap;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('setupNotificationHandler', () => {
  it('routes the cold-start launching tap via getLastNotificationResponseAsync', async () => {
    const onTap = jest.fn();
    EXPO.getLastNotificationResponseAsync.mockResolvedValueOnce(
      response('cold-1', { screen: 'TaskDetail', taskId: 't1' }),
    );
    EXPO.__listeners.length = 0;
    setupNotificationHandler(onTap);
    await flush();

    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onTap.mock.calls[0][0]).toEqual({ screen: 'TaskDetail', taskId: 't1' });
  });

  it('hands the same response to onTap only once when listener and replay both fire', async () => {
    const onTap = jest.fn();
    const resp = response('dup-1', { screen: 'FixedExpenses' });
    EXPO.getLastNotificationResponseAsync.mockResolvedValueOnce(resp);
    EXPO.__listeners.length = 0;
    setupNotificationHandler(onTap);
    await flush();
    expect(onTap).toHaveBeenCalledTimes(1);

    // The live listener firing for the same tap must be deduped.
    const listener = EXPO.__listeners[EXPO.__listeners.length - 1];
    listener(resp);
    await flush();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('routes live taps and ignores ids already handled in an earlier session', async () => {
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify(['old-1|expo.modules.notifications.actions.DEFAULT']));

    const onTap = await setup();
    const listener = EXPO.__listeners[EXPO.__listeners.length - 1];

    listener(response('old-1', { screen: 'MainHome' }));
    await flush();
    expect(onTap).not.toHaveBeenCalled();

    listener(response('live-1', { screen: 'SleepTracker' }));
    await flush();
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onTap.mock.calls[0][0]).toEqual({ screen: 'SleepTracker' });
  });
});
