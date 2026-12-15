import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { addAdminPushToken, getAdminPushTokens } from './data/api';
import { t } from './lib/i18n';
import { parseHHMM } from './lib/time';

const TOKENS_KEY = 'adminPushTokens.v1';
const OUTBOX_KEY = 'adminPushOutbox.v1';
/** An alert held back for want of internet is still worth sending for this long: one duty day. */
const OUTBOX_KEEP_MS = 12 * 60 * 60 * 1000;
const DAILY_REPORT_ID = 'daily-report';
const PUNCH_OUT_ID = 'punch-out-reminder';
const LOCATION_ID = 'location-stopped';
/** How long the staff phone may go quiet before it tells its own owner that location has stopped. */
export const LOCATION_SILENCE_MS = 15 * 60 * 1000;
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export type PushMsg = { title: string; body: string; at: number };

let ready = false;

/** Call once at start-up: how notifications behave while the app is open, and Android channels. */
export async function initNotifications(): Promise<void> {
  if (Platform.OS === 'web' || ready) return;
  ready = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alerts', {
      name: t('Staff ki khabar'),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
    }).catch(() => {});
    await Notifications.setNotificationChannelAsync('report', {
      name: t('Roz ki report'),
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch(() => {});
  }
}

export type RegisterResult =
  | { ok: true }
  | { ok: false; reason: 'web' | 'denied' | 'not-set-up' | 'failed' };

/**
 * Makes this phone an address for staff alerts ("Rahul zone ke bahar"). Admin phones only.
 * 'not-set-up' means the app was built without the push project id (see README, "Push notifications").
 */
export async function registerAdminDevice(): Promise<RegisterResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'web' };
  await initNotifications();
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return { ok: false, reason: 'denied' };

  const projectId =
    (Constants?.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any)?.easConfig?.projectId;
  if (!projectId) return { ok: false, reason: 'not-set-up' };

  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await addAdminPushToken(token);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Asks for permission to show notifications (needed on Android 13+ for the "duty chalu hai" notice). */
export async function askNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  await initNotifications();
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) perm = await Notifications.requestPermissionsAsync();
  return perm.granted;
}

/**
 * Sets the admin phone's daily "report is ready" reminder. It is a reminder kept on the phone itself,
 * so it rings even with no internet; tapping it opens today's report.
 */
export async function scheduleDailyReport(reportTime: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const minutes = parseHHMM(reportTime);
  if (minutes == null) return false;
  await initNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return false;
  await Notifications.cancelScheduledNotificationAsync(DAILY_REPORT_ID).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_REPORT_ID,
    content: {
      title: t('Aaj ki report taiyaar hai'),
      body: t('Yahan dabayein: report ke saath WhatsApp khulega, bas Send dabana hai.'),
      data: { type: 'dailyReport' },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
      channelId: 'report',
    },
  });
  return true;
}

export async function cancelDailyReport(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(DAILY_REPORT_ID).catch(() => {});
}

/**
 * Reminds the staff member on their own phone, at the duty end time, that they have not punched out.
 * Set when they punch in, dropped when they punch out, so it never rings on a day off. It is kept on
 * the phone, so it rings with no internet. `shiftEnd` '' or a time already gone sets nothing.
 */
export async function schedulePunchOutReminder(shiftEnd: string, nowMs: number): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await cancelPunchOutReminder();
  const minutes = parseHHMM(shiftEnd);
  if (minutes == null) return false;
  await initNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return false;
  const at = new Date(nowMs);
  at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (at.getTime() <= nowMs) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: PUNCH_OUT_ID,
    content: {
      title: t('Punch Out karna na bhoolein'),
      body: t('Aaj ki duty khatam. Cafe ke andar hi app kholkar Punch Out karein.'),
      data: { type: 'punchOut' },
      sound: 'default',
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'report' },
  });
  return true;
}

export async function cancelPunchOutReminder(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(PUNCH_OUT_ID).catch(() => {});
}

/**
 * The staff member's own "location band ho gayi" warning, so they can fix it themselves instead of
 * the admin finding a hole in the day afterwards.
 *
 * It works backwards: every GPS reading pushes this reminder {@link LOCATION_SILENCE_MS} further into
 * the future, so while location is on it never arrives. The moment readings stop - location switched
 * off, the phone put the app to sleep - nothing pushes it back any more and it rings. It sits on the
 * phone, so no internet is needed for it to work.
 */
export async function pushBackLocationWarning(nowMs: number): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await initNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return false;
  await Notifications.cancelScheduledNotificationAsync(LOCATION_ID).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: LOCATION_ID,
    content: {
      title: t('Location band ho gayi hai'),
      body: t('Duty ke time location chalu rakhein, warna aaj ka hisaab adhoora reh jayega. App kholkar theek karein.'),
      data: { type: 'locationStopped' },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(nowMs + LOCATION_SILENCE_MS),
      channelId: 'alerts',
    },
  });
  return true;
}

export async function cancelLocationWarning(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(LOCATION_ID).catch(() => {});
}

/**
 * Tells the staff member on their own phone, as it happens, that they have been noted as outside the
 * cafe. The admin is told anyway; this is so nobody is surprised by it at the end of the month.
 */
export async function notifyLeftZone(): Promise<void> {
  if (Platform.OS === 'web') return;
  await initNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: t('Aap cafe se bahar hain'),
      body: t('Bahar ka time gina ja raha hai aur admin ko bhi pata chal gaya hai. Wapas aate hi ye apne aap band ho jayega.'),
      data: { type: 'leftZone' },
      sound: 'default',
    },
    trigger: null,
  });
}

async function adminTokens(): Promise<string[]> {
  try {
    const tokens = await getAdminPushTokens();
    await AsyncStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    return tokens;
  } catch {
    try {
      const cached = JSON.parse((await AsyncStorage.getItem(TOKENS_KEY)) ?? '[]');
      return Array.isArray(cached) ? cached : [];
    } catch {
      return [];
    }
  }
}

/**
 * Sends alerts to the admin's phone(s) through Expo's push service. Throws if they could not be
 * handed over, so the caller can keep them and try again later.
 */
/**
 * Alerts that had no internet when they happened. They are sent, in order, the next time anything
 * gets through or the staff member opens the app, so a phone kept offline all day still tells the
 * admin afterwards what happened and when.
 */
async function readOutbox(now: number): Promise<PushMsg[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return (list as PushMsg[]).filter(
      (m) => m && typeof m.title === 'string' && typeof m.body === 'string' && now - m.at < OUTBOX_KEEP_MS
    );
  } catch {
    return [];
  }
}

async function writeOutbox(list: PushMsg[]): Promise<void> {
  try {
    await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-40)));
  } catch {
    // Nothing to do if the phone cannot even write to itself.
  }
}

/** Try the held-back alerts again. Called when the staff member opens the app. */
export async function flushAdminOutbox(): Promise<void> {
  const held = await readOutbox(Date.now());
  if (held.length === 0) return;
  await writeOutbox(held);
  await sendAdminPush(held);
  await writeOutbox([]);
}

export async function sendAdminPush(msgs: PushMsg[], hold = false): Promise<void> {
  if (Platform.OS === 'web' || msgs.length === 0) return;
  if (hold) {
    // Send what is waiting along with this one, oldest first, and keep the lot if it fails again.
    const held = await readOutbox(Date.now());
    const all = [...held, ...msgs];
    try {
      await sendAdminPush(all);
      await writeOutbox([]);
    } catch (e) {
      await writeOutbox(all);
      throw e;
    }
    return;
  }
  const tokens = await adminTokens();
  if (tokens.length === 0) return;
  const payload = msgs.flatMap((m) =>
    tokens.map((to) => ({
      to,
      title: m.title,
      body: m.body,
      sound: 'default',
      priority: 'high',
      channelId: 'alerts',
    }))
  );
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('PUSH_HTTP_' + res.status);
  } finally {
    clearTimeout(timer);
  }
}
