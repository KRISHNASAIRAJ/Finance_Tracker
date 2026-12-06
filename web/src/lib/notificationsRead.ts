/**
 * notificationsRead — read-state for the Notifications inbox, shared by the
 * inbox page and the Topbar bell badge so they can never disagree.
 * Persisted in localStorage; same-tab updates broadcast via a window event
 * (the native `storage` event only fires in *other* tabs).
 */
const READ_KEY = 'meridian-notifications-read-v1'

export const NOTIFICATIONS_READ_EVENT = 'meridian-notifications-read'

export function loadReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_KEY)
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
  } catch {
    return new Set()
  }
}

export function saveReadIds(ids: Set<string>): void {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify([...ids]))
  } catch (e) {
    /* private mode — read state just won't persist */
    if (import.meta.env.DEV) console.warn('[notificationsRead] could not persist read state', e)
  }
  window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT))
}
