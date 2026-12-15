// Zone tracking while an employee is on duty (between IN and OUT).
//
// On Android this runs as a "foreground service": the phone shows a permanent notification
// ("Duty chalu hai") and keeps giving the app a GPS reading about once a minute, even
// when the app is closed. Each reading goes through stepTracker(); when the employee leaves or
// returns, the day's record is updated and the admin is alerted.
//
// Everything the tracker needs is kept in the phone's storage, because Android may restart the app
// in the background with nothing in memory.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { IS_CONFIGURED, USE_EMULATOR } from '../config';
import { syncTrack } from '../data/api';
import { auth } from '../firebase';
import { t, tIn } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import { dateKey, fmtDur, fmtTime } from '../lib/time';
import { newTrackState, stepTracker, TRACK_CONFIG } from '../lib/tracker';
import type { Fix, TrackConfig, TrackEvent, TrackState } from '../lib/tracker';
import type { Attendance, OutInterval, Zone } from '../lib/types';
import { cancelLocationWarning, notifyLeftZone, pushBackLocationWarning, sendAdminPush } from '../push';
import type { PushMsg } from '../push';
import { devFix, toFix } from './location';

export const TRACK_TASK = 'cafeteria-zone-track';

const KEY = 'zoneTrack.v1';
/** With nothing new to say, the phone still reports in this often, as proof it is alive. */
const HEARTBEAT_MS = 2 * 60 * 1000;
/** An alert that could not be sent (no internet) is retried for this long: one whole duty day. */
const PUSH_KEEP_MS = 12 * 60 * 60 * 1000;
/** The staff member's own "location band ho gayi" reminder is pushed back no more often than this. */
const WARN_EVERY_MS = 4 * 60 * 1000;

type Stored = {
  empId: string;
  name: string;
  /** Every canteen; inside any of them counts as inside. */
  zones?: Zone[];
  /** Kept by app versions before 1.1.1, which knew only one canteen. */
  zone?: Zone;
  /** The admin's language: alerts are written here but read on the admin's phone. */
  lang?: Lang;
  state: TrackState;
  lastSyncAt: number;
  /** True when the record on the server is behind what the phone knows. */
  dirty: boolean;
  pendingPush: PushMsg[];
  /** When a report to the server first failed, while that failure is still going on. */
  netDownSince?: number | null;
  /** When the staff member's own "location band ho gayi" reminder was last pushed back. */
  warnSetAt?: number;
};

/**
 * Moves the staff member's own "location band ho gayi" reminder further away, because a reading just
 * came in. Doing it on every reading would be once a minute, so it is spaced out instead.
 */
async function keepWarningAway(s: Stored, now: number): Promise<void> {
  if (s.warnSetAt != null && now - s.warnSetAt < WARN_EVERY_MS) return;
  const set = await pushBackLocationWarning(now).catch(() => false);
  if (set) s.warnSetAt = now;
}

const WEB_SIM = Platform.OS === 'web' && USE_EMULATOR;
// In the browser simulation, do not make the tester wait 90 seconds to see an exit.
const CONFIG: TrackConfig = WEB_SIM ? { ...TRACK_CONFIG, exitConfirmMs: 8000 } : TRACK_CONFIG;

async function load(): Promise<Stored | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

async function save(s: Stored): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
}

// GPS readings can arrive while the previous one is still being handled; take them one at a time.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

function alertFor(ev: TrackEvent, name: string, lang: Lang): PushMsg {
  if (ev.type === 'exit') {
    return {
      title: tIn(lang, '{name} zone ke bahar', { name }),
      body: tIn(lang, '{time} par bahar gaye.', { time: fmtTime(ev.at) }),
      at: ev.at,
    };
  }
  if (ev.type === 'return') {
    return {
      title: tIn(lang, '{name} wapas aa gaye', { name }),
      body: tIn(lang, '{dur} bahar rahe, {time} par laute.', { dur: fmtDur(ev.durMin, lang), time: fmtTime(ev.at) }),
      at: ev.at,
    };
  }
  if (ev.type === 'gap') {
    return {
      title: tIn(lang, '{name} ke phone se location nahi mili', { name }),
      body: tIn(lang, '{from} se {to} tak ({dur}). Phone ki location band thi, ya phone hi band tha.', {
        from: fmtTime(ev.from),
        to: fmtTime(ev.at),
        dur: fmtDur(ev.durMin, lang),
      }),
      at: ev.at,
    };
  }
  return {
    title: tIn(lang, '{name}: nakli location', { name }),
    body: tIn(lang, 'Is phone mein fake GPS app chal raha hai.'),
    at: ev.at,
  };
}

/** A report reached the server again. The admin is not told about the silence itself. */
function noteNetBack(s: Stored): void {
  s.netDownSince = null;
}

async function flush(s: Stored, now: number): Promise<void> {
  if (!IS_CONFIGURED) return;
  const a = auth();
  await a.authStateReady();
  if (!a.currentUser) return;

  if (s.dirty || now - s.lastSyncAt >= HEARTBEAT_MS) {
    try {
      await syncTrack(s.empId, s.state, now);
      s.lastSyncAt = now;
      s.dirty = false;
      noteNetBack(s);
    } catch {
      // No internet or the day is over on the server: keep `dirty` and try on the next reading.
      s.netDownSince ??= now;
    }
  }

  s.pendingPush = s.pendingPush.filter((m) => now - m.at < PUSH_KEEP_MS);
  if (s.pendingPush.length > 0) {
    try {
      await sendAdminPush(s.pendingPush);
      s.pendingPush = [];
    } catch {
      // kept for the next reading
    }
  }
}

async function processFixes(fixes: Fix[]): Promise<void> {
  const s = await load();
  if (!s) {
    await stopNative();
    return;
  }
  const now = Date.now();
  if (dateKey(now) !== s.state.date) {
    // The duty day is over and OUT was never punched. Stop quietly; the report shows "Punch Out nahi kiya".
    await stopTrackingInner();
    return;
  }
  const ordered = [...fixes].sort((x, y) => x.t - y.t);
  for (const fix of ordered) {
    const r = stepTracker(s.state, fix, s.zones ?? (s.zone ? [s.zone] : []), CONFIG);
    s.state = r.state;
    for (const ev of r.events) {
      s.dirty = true;
      s.pendingPush.push(alertFor(ev, s.name, s.lang ?? 'hinglish'));
      // The admin's alert needs internet; this one is on the staff member's own phone, so they know
      // straight away that leaving has been noted rather than finding out at salary time.
      if (ev.type === 'exit') void notifyLeftZone().catch(() => {});
    }
  }
  await keepWarningAway(s, now);
  await save(s); // before the network, so a reading is never lost if the app is killed mid-send
  await flush(s, now);
  await save(s);
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TRACK_TASK, async ({ data, error }) => {
    if (error) return;
    const locations = data?.locations ?? [];
    if (locations.length === 0) return;
    try {
      await serial(() => processFixes(locations.map(toFix)));
    } catch {
      // never let a background error crash the service
    }
  });
}

async function startNative(): Promise<void> {
  const started = await Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(() => false);
  if (started) return;
  await Location.startLocationUpdatesAsync(TRACK_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 60 * 1000,
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: t('Duty chalu hai'),
      notificationBody: t('Zone check ho raha hai. Punch Out karne par ye band ho jayega.'),
      notificationColor: '#D9AC62',
      killServiceOnDestroy: false,
    },
  });
}

async function stopNative(): Promise<void> {
  if (Platform.OS === 'web') return;
  const started = await Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(() => false);
  if (started) await Location.stopLocationUpdatesAsync(TRACK_TASK).catch(() => {});
}

let simTimer: ReturnType<typeof setInterval> | null = null;
function startWebSim(): void {
  if (!WEB_SIM || simTimer) return;
  simTimer = setInterval(() => {
    const fix = devFix();
    if (fix) void serial(() => processFixes([fix])).catch(() => {});
  }, 4000);
}

function stateFromRecord(att: Attendance, now: number): TrackState {
  const st = newTrackState(att.date, now);
  st.outs = att.outs.map((o) => ({ ...o }));
  const last = st.outs[st.outs.length - 1];
  st.outside = !!last && last.r == null;
  st.gapMin = att.gapMin;
  st.mock = att.mock;
  // Count the time since the phone last reported as a gap, if it is long enough to matter.
  st.lastTickAt = att.lastSeenAt ?? now;
  return st;
}

async function stopTrackingInner(): Promise<void> {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
  await AsyncStorage.removeItem(KEY).catch(() => {});
  await cancelLocationWarning().catch(() => {});
  await stopNative();
}

/**
 * Makes sure tracking is running for an employee who is on duty today. Safe to call again and
 * again (every time the home screen opens): it starts tracking, or repairs it if Android stopped it.
 * Must be called while the app is open on screen. Throws if the phone refuses (permission missing).
 */
export function ensureTracking(
  emp: { id: string; name: string },
  zones: Zone[],
  att: Attendance,
  adminLang: Lang
): Promise<void> {
  return serial(async () => {
    const now = Date.now();
    const cur = await load();
    let s: Stored;
    if (cur && cur.empId === emp.id && cur.state.date === att.date) {
      cur.zones = zones;
      delete cur.zone;
      cur.name = emp.name;
      cur.lang = adminLang;
      s = cur;
    } else {
      s = {
        empId: emp.id,
        name: emp.name,
        zones,
        lang: adminLang,
        state: stateFromRecord(att, now),
        lastSyncAt: att.lastSeenAt ?? now,
        dirty: false,
        pendingPush: [],
      };
    }
    // Arm the staff member's own reminder straight away, so a phone whose location is already off
    // still says so after a quarter of an hour instead of staying quiet all day.
    await keepWarningAway(s, now);
    await save(s);
    if (Platform.OS === 'web') startWebSim();
    else await startNative();
  });
}

/** Stops tracking and forgets the day's state (after OUT, or when the employee is no longer on duty). */
export function stopTracking(): Promise<void> {
  return serial(stopTrackingInner);
}

/** What the phone still knows about the day when OUT is pressed. */
export type DutyWrapUp = {
  /** Outside stretches, with any still-open one closed at OUT. */
  outs: OutInterval[];
  /** The no-signal total, including a silence that only ends now. */
  gapMin: number;
  /** Alerts for the admin that have not gone out yet. */
  alerts: PushMsg[];
};

function wrapUp(s: Stored, now: number): DutyWrapUp {
  const st = s.state;
  const alerts = s.pendingPush.filter((m) => now - m.at < PUSH_KEEP_MS);
  let gapMin = st.gapMin;
  // Location may have been switched on again just to press OUT, before any reading reached the tracker.
  if (st.lastTickAt != null && now - st.lastTickAt > CONFIG.gapMs) {
    const durMin = Math.round((now - st.lastTickAt) / 60000);
    gapMin += durMin;
    if (now - st.lastTickAt >= CONFIG.gapAlertMs) {
      alerts.push(alertFor({ type: 'gap', from: st.lastTickAt, at: now, durMin }, s.name, s.lang ?? 'hinglish'));
    }
  }
  return { outs: st.outs.map((o) => (o.r == null ? { l: o.l, r: now } : { ...o })), gapMin, alerts };
}

/**
 * Ends the day's tracking around punching OUT. `punch` gets what the phone knows (null if it was not
 * tracking) and must throw if OUT did not go through; tracking then carries on. Readings that arrive
 * meanwhile wait, so an alert is not sent twice.
 */
export function finishDuty(now: number, punch: (w: DutyWrapUp | null) => Promise<void>): Promise<void> {
  return serial(async () => {
    const s = await load();
    await punch(s ? wrapUp(s, now) : null);
    await stopTrackingInner();
  });
}

export async function isTrackingRunning(): Promise<boolean> {
  if (Platform.OS === 'web') return simTimer != null;
  return Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(() => false);
}
