// Every date and time in this app is India time (IST, UTC+5:30, no daylight saving),
// whatever the phone's own time zone is set to.

import { getLang } from './i18n.ts';
import type { Lang } from './i18n.ts';

const IST_OFFSET_MS = 330 * 60 * 1000;
export const MIN_MS = 60 * 1000;
export const HOUR_MS = 60 * MIN_MS;
export const DAY_MS = 24 * HOUR_MS;

/** 'YYYY-MM-DD' in IST. */
export type DateKey = string;
/** 'YYYY-MM' in IST. */
export type MonthKey = string;

const MONTHS: Record<Lang, string[]> = {
  hinglish: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};
const DAYS: Record<Lang, string[]> = {
  hinglish: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};

/** Short weekday names starting from Sunday, in the phone's language. */
export function dayNames(lang: Lang = getLang()): string[] {
  return DAYS[lang];
}

function pad(n: number): string {
  return n < 10 ? '0' + n : '' + n;
}

export function istParts(ms: number) {
  const d = new Date(ms + IST_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    hh: d.getUTCHours(),
    mm: d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export function dateKey(ms: number): DateKey {
  const p = istParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function monthKey(ms: number): MonthKey {
  return dateKey(ms).slice(0, 7);
}

export function monthOf(key: DateKey): MonthKey {
  return key.slice(0, 7);
}

export function parseKey(key: string) {
  const [y, m, d] = key.split('-').map((x) => parseInt(x, 10));
  return { y, m, d: d || 1 };
}

/** Epoch ms of an IST wall-clock time on the given date. */
export function keyToMs(key: DateKey, hh = 0, mm = 0): number {
  const { y, m, d } = parseKey(key);
  return Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MS;
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return dateKey(keyToMs(key, 12)) === key;
}

export function daysInMonth(mk: MonthKey): number {
  const { y, m } = parseKey(mk);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday. */
export function dowOfKey(key: DateKey): number {
  const { y, m, d } = parseKey(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(key: DateKey, n: number): DateKey {
  return dateKey(keyToMs(key, 12) + n * DAY_MS);
}

export function addMonths(mk: MonthKey, n: number): MonthKey {
  const { y, m } = parseKey(mk);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function monthDays(mk: MonthKey): DateKey[] {
  const n = daysInMonth(mk);
  const out: DateKey[] = [];
  for (let d = 1; d <= n; d++) out.push(`${mk}-${pad(d)}`);
  return out;
}

/** Minutes since midnight, IST. */
export function minutesOfDay(ms: number): number {
  const p = istParts(ms);
  return p.hh * 60 + p.mm;
}

/** '09:30' → 570. Returns null when the text is not a valid time. */
export function parseHHMM(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

export function toHHMM(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** '9:02 AM' */
export function fmtTime(ms: number | null | undefined): string {
  if (ms == null) return '--';
  const p = istParts(ms);
  const h12 = p.hh % 12 === 0 ? 12 : p.hh % 12;
  return `${h12}:${pad(p.mm)} ${p.hh < 12 ? 'AM' : 'PM'}`;
}

/** '07 Dec 2026, Mon' */
export function fmtDate(key: DateKey, lang: Lang = getLang()): string {
  const { y, m, d } = parseKey(key);
  return `${pad(d)} ${MONTHS[lang][m - 1]} ${y}, ${DAYS[lang][dowOfKey(key)]}`;
}

/** '07 Dec, Mon' */
export function fmtDateShort(key: DateKey, lang: Lang = getLang()): string {
  const { m, d } = parseKey(key);
  return `${pad(d)} ${MONTHS[lang][m - 1]}, ${DAYS[lang][dowOfKey(key)]}`;
}

/** '07 Dec' */
export function fmtDayMonth(key: DateKey, lang: Lang = getLang()): string {
  const { m, d } = parseKey(key);
  return `${pad(d)} ${MONTHS[lang][m - 1]}`;
}

/** '2026-12-07' → '07-12-2026', the way dates are written in India. */
export function keyToDMY(key: DateKey): string {
  const { y, m, d } = parseKey(key);
  return `${pad(d)}-${pad(m)}-${y}`;
}

/** '7-12-2026', '07/12/2026' or '07.12.2026' → '2026-12-07'. Null if it is not a real date. */
export function dmyToKey(text: string): DateKey | null {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text.trim());
  if (!m) return null;
  const key = `${m[3]}-${pad(parseInt(m[2], 10))}-${pad(parseInt(m[1], 10))}`;
  return isValidDateKey(key) ? key : null;
}

/** 'Dec 2026' */
export function fmtMonth(mk: MonthKey, lang: Lang = getLang()): string {
  const { y, m } = parseKey(mk);
  return `${MONTHS[lang][m - 1]} ${y}`;
}

/** 95 → '1 gh 35 min', 20 → '20 min', 120 → '2 ghante' */
export function fmtDur(totalMin: number, lang: Lang = getLang()): string {
  const min = Math.max(0, Math.round(totalMin));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (lang === 'hi') {
    if (min < 60) return `${min} मिनट`;
    return m === 0 ? `${h} ${h === 1 ? 'घंटा' : 'घंटे'}` : `${h} घं ${m} मि`;
  }
  if (min < 60) return `${min} min`;
  return m === 0 ? `${h} ${h === 1 ? 'ghanta' : 'ghante'}` : `${h} gh ${m} min`;
}

/** 2 → '2', 1.5 → '1.5': a count of days that may end in a half. */
export function fmtCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** 10800 → '₹10,800' (Indian digit grouping). */
export function fmtMoney(amount: number): string {
  const n = Math.round(amount);
  const sign = n < 0 ? '-' : '';
  const s = String(Math.abs(n));
  if (s.length <= 3) return `${sign}₹${s}`;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}₹${rest},${last3}`;
}
