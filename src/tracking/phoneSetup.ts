// Getting the phone out of the tracker's way.
//
// Android switches apps off to save battery. On duty that is the difference between the admin seeing
// "Punch In 3:07 PM, duty par hain" and seeing "2 gh se location nahi mil rahi": the phone quietly
// stops the zone service a little while after the staff member puts the app away.
//
// There is no way to read whether this app is exempt, so the phone is asked once and the answer is
// remembered here. "Done" only means the staff member went through the screen, not that they allowed
// it, which is why the home screen keeps a "phir se kholein" button after that.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

const BATTERY_KEY = 'phoneSetup.battery.v1';
const PACKAGE = 'com.cafeteria.attendance';

/** Has the staff member already been through the battery screen on this phone? */
export async function batteryStepDone(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await AsyncStorage.getItem(BATTERY_KEY)) === 'done';
  } catch {
    return false;
  }
}

/**
 * Opens the phone's own "let this app always run" question, which is one tap to allow. Older or
 * unusual phones may not have it; then the whole battery-saver list is opened instead, where the
 * staff member has to find the cafe. Either way the step is marked done, so the card stops nagging.
 */
export async function openBatterySetting(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', {
      data: `package:${PACKAGE}`,
    });
  } catch {
    await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => {});
  }
  await AsyncStorage.setItem(BATTERY_KEY, 'done').catch(() => {});
}

/** Opens this app's own page in Android settings, where "Battery" and "Location" both live. */
export async function openAppSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await IntentLauncher.startActivityAsync('android.settings.APPLICATION_DETAILS_SETTINGS', {
    data: `package:${PACKAGE}`,
  }).catch(() => {});
}

/** Opens the phone's own Location (GPS) switch. */
export async function openLocationSetting(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await IntentLauncher.startActivityAsync('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => {});
}
