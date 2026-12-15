// Getting a newer app file onto everybody's phone without sending the link to each person.
//
// There is no app store here: a new APK only spreads if somebody passes it around. So the admin,
// who installs the new app first, pastes its link once in Settings; every other phone then sees a
// button that downloads it. Small changes need none of this - those arrive on their own, over the
// air, and this file knows nothing about them.

import type { Settings } from './types';

/** The versionCode of the app file installed on this phone. 0 when it cannot be read (browser). */
export function installedCode(raw: string | null | undefined): number {
  const n = Number(String(raw ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Whatever was pasted into the box, only a plain https address is ever opened. */
export function safeApkUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  return /^https:\/\/[^\s]+$/.test(s) ? s : '';
}

/** Where this phone can get a newer app file, or null when it already has the newest. */
export function newAppLink(s: Settings | null | undefined, installed: number): string | null {
  if (!s || installed <= 0) return null;
  const code = Number(s.newAppCode);
  if (!Number.isInteger(code) || code <= installed) return null;
  return safeApkUrl(s.newAppUrl) || null;
}

/** True when this phone holds an app newer than the one the others are being pointed at. */
export function canShareApp(s: Settings | null | undefined, installed: number): boolean {
  if (!s || installed <= 0) return false;
  const code = Number(s.newAppCode);
  return !Number.isInteger(code) || code < installed;
}
