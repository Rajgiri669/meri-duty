import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';

import { USE_EMULATOR } from '../config';
import type { Fix } from '../lib/tracker';

export type FixResult =
  | { ok: true; fix: Fix }
  | { ok: false; reason: 'permission' | 'services' | 'timeout' };

export function toFix(loc: Location.LocationObject): Fix {
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    acc: loc.coords.accuracy,
    t: loc.timestamp || Date.now(),
    mocked: !!loc.mocked,
  };
}

/**
 * Development only (browser + emulators): a pretend GPS position, set from the browser console with
 *   localStorage.setItem('devLocation', '28.6139,77.2090,10')        // lat,lng,accuracy
 * so the zone logic can be tried on a computer that has no GPS. Never used in the phone app.
 */
export function devFix(): Fix | null {
  if (Platform.OS !== 'web' || !USE_EMULATOR) return null;
  try {
    const raw = globalThis.localStorage?.getItem('devLocation');
    if (!raw) return null;
    const [lat, lng, acc, mocked] = raw.split(',');
    const fix: Fix = { lat: parseFloat(lat), lng: parseFloat(lng), acc: parseFloat(acc || '10'), t: Date.now() };
    if (mocked === 'mock') fix.mocked = true;
    return Number.isFinite(fix.lat) && Number.isFinite(fix.lng) ? fix : null;
  } catch {
    return null;
  }
}

export async function hasLocationPermission(): Promise<boolean> {
  if (devFix()) return true;
  const p = await Location.getForegroundPermissionsAsync();
  return p.granted;
}

export async function askLocationPermission(): Promise<boolean> {
  if (devFix()) return true;
  const p = await Location.requestForegroundPermissionsAsync();
  return p.granted;
}

/**
 * "Allow all the time" on Android. Without it the phone cuts location off the moment the staff
 * member leaves the app, so the zone tracker goes silent and the admin sees "location nahi mil rahi"
 * even though nothing is wrong. iOS and the browser need nothing extra, so they answer true.
 */
export async function hasAlwaysPermission(): Promise<boolean> {
  if (devFix()) return true;
  if (Platform.OS !== 'android') return true;
  const p = await Location.getBackgroundPermissionsAsync().catch(() => null);
  return !!p?.granted;
}

/**
 * Asks for "Allow all the time". Android only grants it after plain location is already allowed, and
 * from Android 11 it is not a dialog at all: the phone opens its own Location settings page for this
 * app, where "Allow all the time" has to be tapped. So this can return false and still be on its way.
 * If the phone will not ask any more, this app's own settings page is opened instead.
 */
export async function askAlwaysPermission(): Promise<boolean> {
  if (devFix()) return true;
  if (Platform.OS !== 'android') return true;
  const front = await Location.requestForegroundPermissionsAsync();
  if (!front.granted) {
    if (!front.canAskAgain) await Linking.openSettings().catch(() => {});
    return false;
  }
  const p = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  if (p?.granted) return true;
  // After two refusals Android stops asking and answers "no" by itself. Without this the button
  // would do nothing at all, and Punch In, which needs this permission, could never happen.
  if (p && !p.canAskAgain) await Linking.openSettings().catch(() => {});
  return false;
}

/** Is the phone's own Location (GPS) switch on? */
export async function servicesOn(): Promise<boolean> {
  if (devFix()) return true;
  if (Platform.OS === 'web') return true;
  return Location.hasServicesEnabledAsync().catch(() => true);
}

function timeout<T>(millis: number): Promise<T> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), millis));
}

/** One fresh GPS reading, good enough to judge a punch. */
export async function getFix(): Promise<FixResult> {
  const dev = devFix();
  if (dev) return { ok: true, fix: dev };

  if (!(await askLocationPermission())) return { ok: false, reason: 'permission' };
  if (Platform.OS !== 'web') {
    const on = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!on) return { ok: false, reason: 'services' };
  }
  try {
    const loc = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      timeout<Location.LocationObject>(20000),
    ]);
    return { ok: true, fix: toFix(loc) };
  } catch {
    // GPS was slow: accept a very recent, reasonably sharp reading if the phone has one.
    try {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 60000, requiredAccuracy: 100 });
      if (last) return { ok: true, fix: toFix(last) };
    } catch {
      // fall through
    }
    return { ok: false, reason: 'timeout' };
  }
}
