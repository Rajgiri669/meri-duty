// Over-the-air updates: the small changes that need no new app file. Expo downloads them in the
// background while the app runs; this says when one is ready so the staff member can be told.

import * as Application from 'expo-application';
import * as Updates from 'expo-updates';

import { installedCode } from './appUpdate';

/** The versionCode of the app file on this phone, as Android itself reports it. */
export function installedAppCode(): number {
  return installedCode(Application.nativeBuildVersion);
}

/** True once a downloaded update is only waiting for the app to start again. */
export function usePendingUpdate(): boolean {
  const { isUpdatePending } = Updates.useUpdates();
  return isUpdatePending === true;
}

/** Restarts the app on the downloaded update. */
export async function applyUpdate(): Promise<void> {
  await Updates.reloadAsync().catch(() => {});
}
