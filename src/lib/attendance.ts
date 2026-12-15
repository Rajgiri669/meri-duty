import {
  dateKey,
  daysInMonth,
  dowOfKey,
  minutesOfDay,
  monthDays,
  parseHHMM,
  HOUR_MS,
  MIN_MS,
} from './time.ts';
import type { DateKey, MonthKey } from './time.ts';
import type { Attendance, Employee, PayMode, Settings } from './types.ts';

/**
 * present / half / absent / leave: counted for salary.
 * off:     paid weekly off.
 * holiday: a paid holiday the admin has put on the calendar.
 * waiting: today, working day, not punched in yet (not counted absent until the day is over).
 * na:      before the employee's joining date.
 * future:  a day that has not come yet.
 */
export type DayStatus =
  | 'present'
  | 'half'
  | 'absent'
  | 'leave'
  | 'off'
  | 'holiday'
  | 'waiting'
  | 'na'
  | 'future';

/** If the phone has been silent this long while on duty, the admin is shown a "no signal" warning. */
export const SIGNAL_LOST_AFTER_MS = 15 * MIN_MS;

/** Total time spent outside the zone, in ms. A stretch that is still open is counted up to "now". */
export function outsideMs(att: Attendance, nowMs: number): number {
  let total = 0;
  for (const o of att.outs) {
    let end = o.r;
    if (end == null) {
      if (att.outAt != null) end = att.outAt;
      else if (att.date === dateKey(nowMs)) end = nowMs;
      else end = att.lastSeenAt ?? o.l; // past day, never came back: count until the phone last reported
    }
    if (end > o.l) total += end - o.l;
  }
  return total;
}

/** True when the employee is on duty and currently outside the zone. */
export function isOutNow(att: Attendance | null | undefined): boolean {
  if (!att || att.inAt == null || att.outAt != null) return false;
  const last = att.outs[att.outs.length - 1];
  return !!last && last.r == null;
}

/** Time between IN and OUT in ms. While still on duty today it runs up to "now"; null if it cannot be known. */
export function workedMs(att: Attendance, nowMs: number): number | null {
  if (att.inAt == null) return null;
  if (att.outAt != null) return Math.max(0, att.outAt - att.inAt);
  if (att.date === dateKey(nowMs)) return Math.max(0, nowMs - att.inAt);
  return null;
}

/**
 * The hours this day is judged by: the canteen's own, when it has been given any, and the cafe-wide
 * ones otherwise. Timings that make no sense are ignored rather than obeyed.
 */
export function shiftOf(
  emp: Pick<Employee, 'site'> | null | undefined,
  settings: Settings
): { start: string; end: string } {
  const site = emp?.site;
  const ofSite = site ? settings.siteShifts[site - 1] : undefined;
  const pick = (...tries: (string | undefined)[]) => {
    for (const v of tries) {
      const text = String(v ?? '').trim();
      if (parseHHMM(text) != null) return text;
    }
    return '';
  };
  return {
    start: pick(ofSite?.start, settings.shiftStart),
    end: pick(ofSite?.end, settings.shiftEnd),
  };
}

export function isLate(
  att: Attendance | null | undefined,
  settings: Settings,
  emp?: Pick<Employee, 'site'> | null
): boolean {
  if (!att || att.inAt == null) return false;
  const start = parseHHMM(shiftOf(emp, settings).start);
  if (start == null) return false;
  return minutesOfDay(att.inAt) > start + settings.lateGraceMin;
}

/**
 * True when the employee punched out before duty was over. Only for a day that is finished, and only
 * when the duty end is set and falls on the same day as the start (a shift over midnight is skipped).
 */
export function isEarly(
  att: Attendance | null | undefined,
  settings: Settings,
  emp?: Pick<Employee, 'site'> | null
): boolean {
  if (!att || att.inAt == null || att.outAt == null) return false;
  const hours = shiftOf(emp, settings);
  const start = parseHHMM(hours.start);
  const end = parseHHMM(hours.end);
  if (end == null || start == null || end <= start) return false;
  return minutesOfDay(att.outAt) < end;
}

/** Minutes since the phone last reported, if that is long enough to worry about; otherwise 0. */
export function signalLostMin(att: Attendance | null | undefined, nowMs: number): number {
  if (!att || att.inAt == null || att.outAt != null) return 0;
  if (att.date !== dateKey(nowMs)) return 0;
  const last = att.lastSeenAt ?? att.inAt;
  const gap = nowMs - last;
  return gap > SIGNAL_LOST_AFTER_MS ? Math.round(gap / MIN_MS) : 0;
}

export function dayStatus(
  emp: Pick<Employee, 'joinDate'>,
  key: DateKey,
  att: Attendance | null | undefined,
  settings: Settings,
  nowMs: number
): DayStatus {
  if (key < emp.joinDate) return 'na';
  const today = dateKey(nowMs);
  if (key > today) return 'future';
  if (att?.adminStatus) return att.adminStatus;
  if (att?.inAt != null) {
    if (
      settings.halfDayHours > 0 &&
      att.outAt != null &&
      att.outAt - att.inAt < settings.halfDayHours * HOUR_MS
    ) {
      return 'half';
    }
    return 'present';
  }
  if (settings.holidays.includes(key)) return 'holiday';
  if (settings.weeklyOff.includes(dowOfKey(key))) return 'off';
  if (key === today) return 'waiting';
  return 'absent';
}

export type DayRow = {
  emp: Employee;
  date: DateKey;
  att: Attendance | null;
  status: DayStatus;
  late: boolean;
  /** Punched out before the duty end time. */
  early: boolean;
  outsideMin: number;
  outCount: number;
  workedMin: number | null;
  outNow: boolean;
  signalLostMin: number;
};

export function buildDayRow(
  emp: Employee,
  key: DateKey,
  att: Attendance | null | undefined,
  settings: Settings,
  nowMs: number
): DayRow {
  const a = att ?? null;
  const worked = a ? workedMs(a, nowMs) : null;
  return {
    emp,
    date: key,
    att: a,
    status: dayStatus(emp, key, a, settings, nowMs),
    late: isLate(a, settings, emp),
    early: isEarly(a, settings, emp),
    outsideMin: a ? Math.round(outsideMs(a, nowMs) / MIN_MS) : 0,
    outCount: a ? a.outs.length : 0,
    workedMin: worked == null ? null : Math.round(worked / MIN_MS),
    outNow: isOutNow(a),
    signalLostMin: signalLostMin(a, nowMs),
  };
}

export function buildDayRows(
  emps: Employee[],
  attByEmp: Record<string, Attendance | undefined>,
  key: DateKey,
  settings: Settings,
  nowMs: number
): DayRow[] {
  return emps
    .filter((e) => e.status === 'approved')
    .map((e) => buildDayRow(e, key, attByEmp[e.id], settings, nowMs))
    .filter((r) => r.status !== 'na')
    .sort((a, b) => a.emp.name.localeCompare(b.emp.name));
}

export type DayTotals = {
  total: number;
  present: number;
  half: number;
  absent: number;
  leave: number;
  /** Weekly offs and holidays together. */
  off: number;
  waiting: number;
  late: number;
  outNow: number;
};

export function dayTotals(rows: DayRow[]): DayTotals {
  const t: DayTotals = {
    total: rows.length,
    present: 0,
    half: 0,
    absent: 0,
    leave: 0,
    off: 0,
    waiting: 0,
    late: 0,
    outNow: 0,
  };
  for (const r of rows) {
    if (r.status === 'present') t.present++;
    else if (r.status === 'half') t.half++;
    else if (r.status === 'absent') t.absent++;
    else if (r.status === 'leave') t.leave++;
    else if (r.status === 'off' || r.status === 'holiday') t.off++;
    else if (r.status === 'waiting') t.waiting++;
    if (r.late) t.late++;
    if (r.outNow) t.outNow++;
  }
  return t;
}

export type MonthSummary = {
  emp: Employee;
  month: MonthKey;
  days: DayRow[];
  present: number;
  half: number;
  absent: number;
  /** Days the admin marked as paid leave. These are paid on top of the monthly allowance. */
  leave: number;
  off: number;
  holiday: number;
  /** Days of this month before the employee joined (not paid). */
  notJoined: number;
  late: number;
  outsideMin: number;
  /** One day's pay: monthly salary ÷ number of days in the month. */
  dayRate: number;
  /** Leave taken, in days: each absent day is 1, each half day is 0.5. */
  leaveUsed: number;
  /** How many of those days the monthly allowance covers (not cut). */
  leaveFree: number;
  /** How many of those days are cut from pay. */
  cutDays: number;
  /** Pay cut for leave beyond the allowance. */
  deduction: number;
  /** How pay was worked out for this month. */
  mode: PayMode;
  /** Days being paid for: in a daily wage, the days actually worked (a half day counts as half). */
  paidDays: number;
  /** Days of this month that are not over yet: today before the punch, and every day after it. */
  notOver: number;
  /** Salary payable. Only days that are over are paid, so a running month is worth what it has earned. */
  net: number;
  /** True when the month has days that are not over yet. */
  running: boolean;
};

/**
 * One day's pay is always the monthly salary ÷ days in the month. There are two ways to use it,
 * chosen in Settings.
 *
 * 'month': weekly offs, holidays and days the admin marks as paid leave are paid. An absent day is a
 * day of leave and a half day is half a day of leave; the first `paidLeavePerMonth` days of leave in
 * a month are not cut, the rest are cut at one day's pay each. Days that are not over yet are not
 * paid, so a month still running is worth what has been earned so far, day by day, and the salary
 * grows as the days pass instead of being assumed.
 *
 * 'day' (a daily wage): only the days worked are paid - every day present is one day's pay, a half
 * day is half, and a day the admin marked as paid leave is paid too. Absences, weekly offs and
 * holidays bring nothing, and the monthly leave allowance does not apply. A month still running is
 * worth what has been earned so far, not what it may add up to.
 *
 * Days before the joining date are not paid either way.
 */
export function monthSummary(
  emp: Employee,
  month: MonthKey,
  attByDate: Record<DateKey, Attendance | undefined>,
  settings: Settings,
  nowMs: number
): MonthSummary {
  const keys = monthDays(month);
  const days = keys.map((k) => buildDayRow(emp, k, attByDate[k], settings, nowMs));
  const s: MonthSummary = {
    emp,
    month,
    days,
    present: 0,
    half: 0,
    absent: 0,
    leave: 0,
    off: 0,
    holiday: 0,
    notJoined: 0,
    late: 0,
    outsideMin: 0,
    dayRate: emp.salary / daysInMonth(month),
    mode: settings.payMode === 'day' ? 'day' : 'month',
    paidDays: 0,
    notOver: 0,
    leaveUsed: 0,
    leaveFree: 0,
    cutDays: 0,
    deduction: 0,
    net: 0,
    running: false,
  };
  for (const r of days) {
    if (r.status === 'present') s.present++;
    else if (r.status === 'half') s.half++;
    else if (r.status === 'absent') s.absent++;
    else if (r.status === 'leave') s.leave++;
    else if (r.status === 'off') s.off++;
    else if (r.status === 'holiday') s.holiday++;
    else if (r.status === 'na') s.notJoined++;
    else if (r.status === 'future' || r.status === 'waiting') {
      s.running = true;
      s.notOver++;
    }
    if (r.late) s.late++;
    s.outsideMin += r.outsideMin;
  }
  s.leaveUsed = s.absent + 0.5 * s.half;
  if (s.mode === 'day') {
    // A daily wage: the days worked are the whole of it. Nothing is "cut", because nothing beyond
    // those days was ever owed.
    s.leaveFree = 0;
    s.cutDays = s.leaveUsed;
    s.deduction = 0;
    s.paidDays = s.present + 0.5 * s.half + s.leave;
  } else {
    s.leaveFree = Math.min(s.leaveUsed, Math.max(0, settings.paidLeavePerMonth));
    s.cutDays = s.leaveUsed - s.leaveFree;
    s.deduction = s.dayRate * s.cutDays;
    s.paidDays = Math.max(0, keys.length - s.notJoined - s.notOver - s.cutDays);
  }
  s.net = Math.max(0, s.dayRate * s.paidDays);
  return s;
}

/** One finished day on the salary list: what it was, and what it put in the pocket. */
export type DayPay = {
  date: DateKey;
  status: DayStatus;
  /** What this day earned. */
  amount: number;
  /** The month's earnings up to and including this day. */
  total: number;
  /** A day off that the monthly free-chhutti allowance covered, so nothing was cut. */
  free: boolean;
};

/**
 * The month day by day, in plain money: every day that is over, what it earned, and the running
 * total. The days add up to exactly the month's salary, so the staff member can check it themself.
 *
 * In the monthly way, the free-chhutti allowance is used up in the order the days came: the first
 * days off in the month are paid in full, later ones are cut.
 */
export function dayByDayPay(s: MonthSummary, settings: Settings): DayPay[] {
  const out: DayPay[] = [];
  const allowance = s.mode === 'day' ? 0 : Math.max(0, settings.paidLeavePerMonth);
  let usedLeave = 0;
  let total = 0;
  for (const r of s.days) {
    if (r.status === 'na' || r.status === 'future' || r.status === 'waiting') continue;
    let amount = 0;
    let free = false;
    if (s.mode === 'day') {
      // A daily wage: only the days worked, and the days the admin marked as paid leave.
      amount = r.status === 'present' || r.status === 'leave' ? s.dayRate : r.status === 'half' ? s.dayRate / 2 : 0;
    } else if (r.status === 'absent' || r.status === 'half') {
      const costs = r.status === 'absent' ? 1 : 0.5;
      const covered = Math.max(0, Math.min(costs, allowance - usedLeave));
      usedLeave += costs;
      free = covered >= costs;
      amount = s.dayRate * (1 - (costs - covered));
    } else {
      // Present, paid leave, weekly off and holidays are full days of pay.
      amount = s.dayRate;
    }
    total += amount;
    out.push({ date: r.date, status: r.status, amount, total, free });
  }
  return out;
}

/** Pay for the days of this month that are not over yet, in whole rupees. */
export function notOverCut(s: MonthSummary): number {
  if (s.notOver === 0 || s.mode === 'day') return 0;
  return Math.max(0, Math.round(s.dayRate * s.notOver));
}

/**
 * Pay not earned because the employee joined part-way through the month, in whole rupees.
 * Worked out from the other rounded figures so that salary - this - the rest = net on screen.
 */
export function notJoinedCut(s: MonthSummary): number {
  if (s.notJoined === 0) return 0;
  return Math.max(0, Math.round(s.emp.salary) - notOverCut(s) - Math.round(s.deduction) - Math.round(s.net));
}
