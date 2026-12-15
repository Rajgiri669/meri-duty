import { t } from './i18n.ts';
import { dayStatus } from './attendance.ts';
import { addDays, daysInMonth, fmtCount, fmtDayMonth, fmtMoney, monthDays } from './time.ts';
import type { DateKey, MonthKey } from './time.ts';
import type { Attendance, Employee, Settings, SiteNo } from './types.ts';

/**
 * A staff member asks for days off from their own phone; the admin answers yes or no.
 * On yes, every day of the request is written on the attendance sheet, so the salary
 * and the reports work it out exactly as they do for any other day the admin marks.
 */
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type LeaveRequest = {
  id: string;
  empId: string;
  /** Kept on the request so the admin's list reads right even if the staff record changes later. */
  name: string;
  site: SiteNo | null;
  from: DateKey;
  to: DateKey;
  reason: string;
  status: LeaveStatus;
  /** Once approved: true = these days are paid on top of the monthly allowance. */
  paid: boolean;
  createdAt: number | null;
  decidedAt: number | null;
};

/** The most days one request may cover. */
export const MAX_LEAVE_DAYS = 15;

/** How far ahead a request may be made. */
export const LEAVE_AHEAD_DAYS = 60;

/** Every day the request covers, first to last. */
export function leaveDates(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = [];
  for (let k = from; k <= to && out.length < MAX_LEAVE_DAYS; k = addDays(k, 1)) out.push(k);
  return out;
}

export function leaveDayCount(r: Pick<LeaveRequest, 'from' | 'to'>): number {
  return leaveDates(r.from, r.to).length;
}

/** True when two requests cover any of the same days. */
export function leaveOverlaps(a: Pick<LeaveRequest, 'from' | 'to'>, b: Pick<LeaveRequest, 'from' | 'to'>): boolean {
  return a.from <= b.to && b.from <= a.to;
}

/** Requests that still stand: waiting for an answer, or granted and not yet over. */
export function liveLeaves(list: LeaveRequest[], today: DateKey): LeaveRequest[] {
  return list.filter((r) => (r.status === 'pending' || r.status === 'approved') && r.to >= today);
}

export type LeaveProblem = 'past' | 'too-long' | 'too-far' | 'overlap' | null;

/** Why this request cannot be sent, or null if it can. */
export function leaveProblem(
  from: DateKey,
  to: DateKey,
  today: DateKey,
  existing: LeaveRequest[]
): LeaveProblem {
  if (from < today) return 'past';
  if (from > addDays(today, LEAVE_AHEAD_DAYS)) return 'too-far';
  // Counted off the first day, because leaveDates() stops at the limit and so can never report more.
  if (to < from || to > addDays(from, MAX_LEAVE_DAYS - 1)) return 'too-long';
  if (liveLeaves(existing, today).some((r) => leaveOverlaps(r, { from, to }))) return 'overlap';
  return null;
}

export function leaveProblemText(p: Exclude<LeaveProblem, null>): string {
  switch (p) {
    case 'past':
      return t('Beete hue din ki chhutti nahi maang sakte. Us din ke liye admin se kahein.');
    case 'too-far':
      return t('Itni door ki chhutti abhi nahi maang sakte. {n} din ke andar ka din chunein.', { n: LEAVE_AHEAD_DAYS });
    case 'too-long':
      return t('Ek baar mein {n} din tak ki chhutti maang sakte hain.', { n: MAX_LEAVE_DAYS });
    default:
      return t('In dino ki chhutti pehle hi maangi hui hai.');
  }
}

/** '08 Dec' for one day, '08 Dec se 10 Dec tak' for more. */
export function leaveRangeText(r: Pick<LeaveRequest, 'from' | 'to'>): string {
  if (r.from === r.to) return fmtDayMonth(r.from);
  return t('{from} se {to} tak', { from: fmtDayMonth(r.from), to: fmtDayMonth(r.to) });
}

/** '08 Dec, 1 din' — the line that names a request on screen. */
export function leaveLineText(r: Pick<LeaveRequest, 'from' | 'to'>): string {
  return t('{range}, {n} din', { range: leaveRangeText(r), n: leaveDayCount(r) });
}


/**
 * What saying yes to this request will cost, worked out the same way the month's salary is, so the
 * admin is told the figure before answering instead of finding it at the end of the month.
 *
 * The free days are per month, so a request that crosses into the next month gets its own allowance
 * there. Days already taken off that month's allowance are counted first.
 */
export type LeaveCost = {
  /** Days of this request that the monthly allowance covers. */
  free: number;
  /** Days of this request whose pay will be cut. */
  cut: number;
  /** The cut, in rupees. */
  amount: number;
};

export function leaveCost(
  req: Pick<LeaveRequest, 'from' | 'to'>,
  emp: Employee,
  byDate: Record<DateKey, Attendance | undefined>,
  settings: Settings,
  nowMs: number
): LeaveCost {
  const asked = leaveDates(req.from, req.to);
  const out: LeaveCost = { free: 0, cut: 0, amount: 0 };
  const months = [...new Set(asked.map((k) => k.slice(0, 7) as MonthKey))];
  for (const month of months) {
    const inMonth = asked.filter((k) => k.startsWith(month)).length;
    // On a daily wage there is no allowance: a day not worked is simply a day not paid.
    let left = settings.payMode === 'day' ? 0 : Math.max(0, settings.paidLeavePerMonth);
    if (left > 0) {
      for (const key of monthDays(month)) {
        if (asked.includes(key)) continue;
        const st = dayStatus(emp, key, byDate[key], settings, nowMs);
        if (st === 'absent') left -= 1;
        else if (st === 'half') left -= 0.5;
      }
      left = Math.max(0, left);
    }
    const free = Math.min(inMonth, left);
    const cut = inMonth - free;
    out.free += free;
    out.cut += cut;
    out.amount += (cut * emp.salary) / daysInMonth(month);
  }
  out.amount = Math.round(out.amount);
  return out;
}

/** The one line that tells the admin what saying yes will do to this month's salary. */
export function leaveCostText(c: LeaveCost): string {
  if (c.cut === 0) return t('Poore {n} din free hain: paisa nahi katega.', { n: fmtCount(c.free) });
  if (c.free === 0) return t('{n} din ka paisa katega: {amount}.', { n: fmtCount(c.cut), amount: fmtMoney(c.amount) });
  return t('{free} din free, {cut} din ka paisa katega: {amount}.', {
    free: fmtCount(c.free),
    cut: fmtCount(c.cut),
    amount: fmtMoney(c.amount),
  });
}

export function leaveStatusLabel(r: Pick<LeaveRequest, 'status' | 'paid'>): string {
  switch (r.status) {
    case 'pending':
      return t('Jawab ka intezaar');
    case 'approved':
      return r.paid ? t('Mil gayi, paisa nahi katega') : t('Mil gayi');
    case 'rejected':
      return t('Reject kar diya');
    default:
      return t('Wapas le li');
  }
}
