import { t } from './i18n.ts';
import { minutesOfDay, parseHHMM } from './time.ts';
import type { DateKey } from './time.ts';
import type { SiteNo } from './types.ts';

/**
 * "Mujhe aaj jaldi jaana hai."
 *
 * Duty has a finishing time. Someone who has to leave before it writes the reason from their own
 * phone; the admin's phone rings and the admin says yes or no. Until the yes, the app does not let
 * them punch out. After duty is over, nobody needs permission to go home.
 *
 * One request per person per day: the record's id is `{employee}_{date}`.
 */
export type EarlyStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type EarlyOut = {
  id: string;
  empId: string;
  /** Kept on the request so the admin's list reads right even if the staff record changes later. */
  name: string;
  site: SiteNo | null;
  date: DateKey;
  reason: string;
  status: EarlyStatus;
  createdAt: number | null;
  decidedAt: number | null;
};

/** The longest reason that is stored, in letters. */
export const MAX_REASON = 200;

export function earlyId(empId: string, date: DateKey): string {
  return `${empId}_${date}`;
}

/**
 * True when duty is not over yet, so going home now needs the admin's permission.
 * With no finishing time set in Settings, nobody is early and nothing is asked.
 */
export function needsPermission(dutyEnd: string, nowMs: number): boolean {
  const end = parseHHMM(dutyEnd);
  if (end == null) return false;
  return minutesOfDay(nowMs) < end;
}

/** The one request that counts for a day: not taken back, and for that day. */
export function liveEarly(list: EarlyOut[], date: DateKey): EarlyOut | null {
  return list.find((r) => r.date === date && r.status !== 'cancelled') ?? null;
}

/** May this person punch out right now? */
export function canPunchOut(
  dutyEnd: string,
  nowMs: number,
  early: EarlyOut | null
): { ok: true } | { ok: false; why: 'ask' | 'waiting' | 'refused' } {
  if (!needsPermission(dutyEnd, nowMs)) return { ok: true };
  if (early?.status === 'approved') return { ok: true };
  if (early?.status === 'pending') return { ok: false, why: 'waiting' };
  if (early?.status === 'rejected') return { ok: false, why: 'refused' };
  return { ok: false, why: 'ask' };
}

export function earlyStatusLabel(s: EarlyStatus): string {
  if (s === 'pending') return t('Jawab ka intezaar');
  if (s === 'approved') return t('Ijazat mil gayi');
  if (s === 'rejected') return t('Mana kar diya');
  return t('Wapas le liya');
}
