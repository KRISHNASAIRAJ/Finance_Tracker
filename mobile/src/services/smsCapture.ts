/**
 * smsCapture — typed bridge to the Android SMS/notification capture module.
 *
 * The native module (mobile/android/.../sms) spools messages after removing
 * OTP codes, CVV/PIN/expiry and the full card number. JS never sees those
 * details; it only receives the scrubbed text.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface NativeSmsEvent {
  id: string;
  sender: string;
  body: string;
  /** Epoch milliseconds. */
  receivedAt: number;
  source: 'sms' | 'notification' | 'inbox';
}

export interface NativeOtpAnswer {
  id: string;
  answer: 'yes' | 'no';
  at: number;
}

export interface SmsCaptureStatus {
  smsPermission: boolean;
  notificationAccess: boolean;
  spooled: number;
  pendingOtps: number;
}

interface SmsCaptureNativeModule {
  drainEvents(): Promise<NativeSmsEvent[]>;
  drainOtpAnswers(): Promise<NativeOtpAnswer[]>;
  getStatus(): Promise<SmsCaptureStatus>;
  openNotificationAccessSettings(): Promise<boolean>;
  scanInbox(): Promise<number>;
  clearNotifications(): Promise<boolean>;
}

const EMPTY_STATUS: SmsCaptureStatus = {
  smsPermission: false,
  notificationAccess: false,
  spooled: 0,
  pendingOtps: 0,
};

function nativeModule(): SmsCaptureNativeModule | null {
  if (Platform.OS !== 'android') return null;
  return (NativeModules.SmsCapture as SmsCaptureNativeModule | undefined) ?? null;
}

/** Android-only; the screen hides itself elsewhere. */
export function isSmsCaptureSupported(): boolean {
  return nativeModule() != null;
}

/**
 * Cancel the capture notifications once the messages were reviewed: a
 * confirmed message must not keep nagging or stack another notice.
 */
export async function clearSmsCaptureNotifications(): Promise<void> {
  try {
    await nativeModule()?.clearNotifications();
  } catch {
    // Best effort: the inbox is the source of truth.
  }
}

export async function getSmsCaptureStatus(): Promise<SmsCaptureStatus> {
  const native = nativeModule();
  if (!native) return EMPTY_STATUS;
  try {
    return await native.getStatus();
  } catch {
    return EMPTY_STATUS;
  }
}

/** Take everything the native layer spooled since the last drain. */
export async function drainSmsCapture(): Promise<{
  events: NativeSmsEvent[];
  otpAnswers: NativeOtpAnswer[];
}> {
  const native = nativeModule();
  if (!native) return { events: [], otpAnswers: [] };
  const [events, otpAnswers] = await Promise.all([
    native.drainEvents(),
    native.drainOtpAnswers(),
  ]);
  return { events: events ?? [], otpAnswers: otpAnswers ?? [] };
}

/**
 * Recover messages missed while the process was stopped: scans the SMS inbox
 * since the last scan. No-op without READ_SMS permission.
 */
export async function scanSmsInbox(): Promise<number> {
  const native = nativeModule();
  if (!native) return 0;
  try {
    return await native.scanInbox();
  } catch {
    return 0;
  }
}

/** Open the system "Notification access" list (the listener toggle lives there). */
export async function openNotificationAccessSettings(): Promise<void> {
  const native = nativeModule();
  if (!native) return;
  try {
    await native.openNotificationAccessSettings();
  } catch {
    // The settings screen refused to open; nothing else to do.
  }
}

/**
 * Ask for the SMS runtime permissions. On Android 10+ these are
 * hard-restricted for sideloaded apps: if the toggle is greyed out the user
 * must first allow restricted settings (Settings → Apps → Meridian → ⋮).
 */
export async function requestSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      PermissionsAndroid.PERMISSIONS.READ_SMS,
    ]);
    return Object.values(result).every((v) => v === PermissionsAndroid.RESULTS.GRANTED);
  } catch {
    return false;
  }
}
