import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  buildDayRows,
  dayByDayPay,
  dayStatus,
  dayTotals,
  isEarly,
  isLate,
  monthSummary,
  notJoinedCut,
  notOverCut,
  outsideMs,
  signalLostMin,
} from '../src/lib/attendance.ts';
import { canShareApp, installedCode, newAppLink, safeApkUrl } from '../src/lib/appUpdate.ts';
import { canPunchOut, earlyId, liveEarly, needsPermission } from '../src/lib/early.ts';
import type { EarlyOut } from '../src/lib/early.ts';
import { shiftOf } from '../src/lib/attendance.ts';
import { distanceM } from '../src/lib/geo.ts';
import { HI } from '../src/lib/hi.ts';
import { setLang, t, tIn } from '../src/lib/i18n.ts';
import {
  LEAVE_AHEAD_DAYS,
  leaveCost,
  leaveCostText,
  leaveDates,
  leaveDayCount,
  leaveLineText,
  leaveOverlaps,
  leaveProblem,
  leaveStatusLabel,
  liveLeaves,
} from '../src/lib/leave.ts';
import type { LeaveRequest } from '../src/lib/leave.ts';
import { mapPins, unplaced } from '../src/lib/livemap.ts';
import { advanceTotal, amountDue } from '../src/lib/payroll.ts';
import { qrPath } from '../src/lib/qr.ts';
import {
  awayLine,
  dailyReportText,
  leaveLine,
  monthlyReportText,
  paymentListText,
  salarySlipText,
  siteName,
  whatsAppLinks,
} from '../src/lib/report.ts';
import {
  addDays,
  addMonths,
  dateKey,
  daysInMonth,
  dowOfKey,
  fmtDate,
  fmtDur,
  fmtMoney,
  fmtMonth,
  fmtTime,
  isValidDateKey,
  keyToMs,
  monthDays,
  parseHHMM,
  MIN_MS,
} from '../src/lib/time.ts';
import { isOverdue, sortTasks } from '../src/lib/task.ts';
import type { Task } from '../src/lib/task.ts';
import { dayTimeline } from '../src/lib/timeline.ts';
import { newTrackState, punchCheck, stepTracker, TRACK_CONFIG } from '../src/lib/tracker.ts';
import type { Fix } from '../src/lib/tracker.ts';
import { cafeZones, cleanMobile, DEFAULT_SETTINGS, readSiteNames } from '../src/lib/types.ts';
import type { Attendance, Employee, Payroll, Settings, Zone } from '../src/lib/types.ts';
import { isValidUpiId, parseUpi, upiPayUrl } from '../src/lib/upi.ts';

// The older tests below were written for "Sunday off, every absence is cut".
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  zone: { lat: 28.6139, lng: 77.209, radius: 100 },
  weeklyOff: [0],
  paidLeavePerMonth: 0,
};
// The cafe's own rule: no weekly off, 2 days of leave a month are not cut.
const cafeRule: Settings = { ...settings, weeklyOff: [], paidLeavePerMonth: 2 };
const zone = settings.zone as Zone;

function emp(over: Partial<Employee> = {}): Employee {
  return {
    id: 'e1',
    name: 'Rahul',
    phone: '9999999999',
    job: 'Cook',
    salary: 12000,
    joinDate: '2026-01-01',
    status: 'approved',
    bankName: 'Test Bank',
    accountNumber: '000011112222',
    ifsc: 'TEST0000001',
    upiId: '',
    upiName: '',
    deviceUid: 'u1',
    deviceName: '',
    createdAt: null,
    site: null,
    ...over,
  };
}

function att(date: string, over: Partial<Attendance> = {}): Attendance {
  return {
    empId: 'e1',
    name: 'Rahul',
    date,
    inAt: keyToMs(date, 9, 0),
    outAt: keyToMs(date, 18, 0),
    inDist: 10,
    outDist: 12,
    site: null,
    outs: [],
    outsideNow: false,
    lastSeenAt: null,
    gapMin: 0,
    mock: false,
    adminStatus: null,
    note: '',
    ...over,
  };
}

/** A point `metres` north of the zone centre. */
function north(metres: number, t: number, acc = 10, mocked = false): Fix {
  return { lat: zone.lat + metres / 111320, lng: zone.lng, acc, t, mocked };
}

// ---------- time ----------

test('IST date does not depend on the UTC date', () => {
  // 2026-12-06 20:00 UTC is already 2026-12-07 01:30 in India.
  assert.equal(dateKey(Date.UTC(2026, 11, 6, 20, 0)), '2026-12-07');
  assert.equal(dateKey(Date.UTC(2026, 11, 6, 18, 29)), '2026-12-06');
  assert.equal(dateKey(Date.UTC(2026, 11, 6, 18, 30)), '2026-12-07');
});

test('keyToMs and dateKey round-trip', () => {
  const ms = keyToMs('2026-12-07', 9, 2);
  assert.equal(dateKey(ms), '2026-12-07');
  assert.equal(fmtTime(ms), '9:02 AM');
  assert.equal(fmtTime(keyToMs('2026-12-07', 0, 5)), '12:05 AM');
  assert.equal(fmtTime(keyToMs('2026-12-07', 12, 0)), '12:00 PM');
  assert.equal(fmtTime(keyToMs('2026-12-07', 22, 0)), '10:00 PM');
});

test('calendar helpers', () => {
  assert.equal(daysInMonth('2026-02'), 28);
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(daysInMonth('2026-12'), 31);
  assert.equal(monthDays('2026-11').length, 30);
  assert.equal(dowOfKey('2026-12-07'), 1); // Monday
  assert.equal(dowOfKey('2026-12-06'), 0); // Sunday
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('2026-02-28'), true);
  assert.equal(isValidDateKey('26-2-28'), false);
});

test('formatters', () => {
  assert.equal(parseHHMM('09:30'), 570);
  assert.equal(parseHHMM('9:05'), 545);
  assert.equal(parseHHMM('24:00'), null);
  assert.equal(parseHHMM('abc'), null);
  assert.equal(fmtDur(20), '20 min');
  assert.equal(fmtDur(95), '1 gh 35 min');
  assert.equal(fmtDur(120), '2 ghante');
  assert.equal(fmtDur(60), '1 ghanta');
  assert.equal(fmtMoney(10800), '₹10,800');
  assert.equal(fmtMoney(125000), '₹1,25,000');
  assert.equal(fmtMoney(900), '₹900');
  assert.equal(fmtMoney(1234567.4), '₹12,34,567');
});

// ---------- geo ----------

test('distance is right to within a metre over short ranges', () => {
  assert.ok(Math.abs(distanceM(zone, north(100, 0)) - 100) < 1);
  assert.ok(Math.abs(distanceM(zone, north(250, 0)) - 250) < 1);
  assert.equal(distanceM(zone, zone), 0);
});

// ---------- day status ----------

test('day status', () => {
  const now = keyToMs('2026-12-10', 14, 0); // Thursday afternoon
  const e = emp({ joinDate: '2026-12-03' });
  assert.equal(dayStatus(e, '2026-12-02', undefined, settings, now), 'na');
  assert.equal(dayStatus(e, '2026-12-11', undefined, settings, now), 'future');
  assert.equal(dayStatus(e, '2026-12-06', undefined, settings, now), 'off'); // Sunday
  assert.equal(dayStatus(e, '2026-12-07', undefined, settings, now), 'absent');
  assert.equal(dayStatus(e, '2026-12-10', undefined, settings, now), 'waiting');
  assert.equal(dayStatus(e, '2026-12-08', att('2026-12-08'), settings, now), 'present');
  // worked a Sunday: counts as present, not off
  assert.equal(dayStatus(e, '2026-12-06', att('2026-12-06'), settings, now), 'present');
  // left after 3 hours: half day
  const short = att('2026-12-08', { outAt: keyToMs('2026-12-08', 12, 0) });
  assert.equal(dayStatus(e, '2026-12-08', short, settings, now), 'half');
  // forgot to punch OUT: still a full day
  assert.equal(dayStatus(e, '2026-12-08', att('2026-12-08', { outAt: null }), settings, now), 'present');
  // admin's word wins over the punches, both ways
  assert.equal(
    dayStatus(e, '2026-12-08', att('2026-12-08', { adminStatus: 'absent' }), settings, now),
    'absent'
  );
  assert.equal(
    dayStatus(e, '2026-12-07', att('2026-12-07', { inAt: null, outAt: null, adminStatus: 'leave' }), settings, now),
    'leave'
  );
});

test('late is measured against shift start plus grace', () => {
  assert.equal(isLate(att('2026-12-08', { inAt: keyToMs('2026-12-08', 9, 15) }), settings), false);
  assert.equal(isLate(att('2026-12-08', { inAt: keyToMs('2026-12-08', 9, 16) }), settings), true);
  assert.equal(isLate(null, settings), false);
});

test('Punch Out before the duty end time counts as leaving early', () => {
  const d = '2026-12-08';
  const day = (h: number, m = 0) => att(d, { inAt: keyToMs(d, 9, 0), outAt: keyToMs(d, h, m) });
  assert.equal(settings.shiftEnd, '18:00');
  assert.equal(isEarly(day(17, 30), settings), true);
  assert.equal(isEarly(day(18), settings), false, 'bang on time is not early');
  assert.equal(isEarly(day(19), settings), false);
  // still on duty: nothing to judge yet
  assert.equal(isEarly(att(d, { inAt: keyToMs(d, 9, 0) }), settings), false);
  assert.equal(isEarly(null, settings), false);
  // the admin can switch the whole thing off by leaving the end time empty
  assert.equal(isEarly(day(17, 30), { ...settings, shiftEnd: '' }), false);
  // a shift that runs past midnight is skipped rather than guessed at
  assert.equal(isEarly(day(17, 30), { ...settings, shiftStart: '22:00', shiftEnd: '02:00' }), false);
});

// ---------- outside time ----------

test('outside time adds up closed and open stretches', () => {
  const d = '2026-12-08';
  const closed = att(d, {
    outs: [
      { l: keyToMs(d, 11, 0), r: keyToMs(d, 11, 20) },
      { l: keyToMs(d, 15, 0), r: keyToMs(d, 15, 15) },
    ],
  });
  assert.equal(outsideMs(closed, keyToMs(d, 20, 0)) / MIN_MS, 35);

  // still out, still on duty, today: counted up to now
  const open = att(d, { outAt: null, outs: [{ l: keyToMs(d, 16, 0), r: null }] });
  assert.equal(outsideMs(open, keyToMs(d, 16, 45)) / MIN_MS, 45);

  // went out and then punched OUT without the phone seeing a return: counted up to OUT
  const outThenOut = att(d, { outs: [{ l: keyToMs(d, 17, 30), r: null }] });
  assert.equal(outsideMs(outThenOut, keyToMs(d, 23, 0)) / MIN_MS, 30);

  // past day, never came back, never punched OUT: counted up to the phone's last report
  const past = att(d, {
    outAt: null,
    lastSeenAt: keyToMs(d, 19, 0),
    outs: [{ l: keyToMs(d, 18, 0), r: null }],
  });
  assert.equal(outsideMs(past, keyToMs('2026-12-09', 10, 0)) / MIN_MS, 60);
});

test('signal-lost warning only while on duty today', () => {
  const d = '2026-12-08';
  const onDuty = att(d, { outAt: null, lastSeenAt: keyToMs(d, 12, 0) });
  assert.equal(signalLostMin(onDuty, keyToMs(d, 12, 10)), 0);
  assert.equal(signalLostMin(onDuty, keyToMs(d, 12, 45)), 45);
  assert.equal(signalLostMin(att(d, { lastSeenAt: keyToMs(d, 12, 0) }), keyToMs(d, 19, 0)), 0);
  assert.equal(signalLostMin(onDuty, keyToMs('2026-12-09', 9, 0)), 0);
});

// ---------- salary ----------

test('salary: 12,000 in a 30-day month with 3 absences is 10,800', () => {
  // November 2026 has 30 days and five Sundays (1, 8, 15, 22, 29).
  const now = keyToMs('2026-12-05', 10, 0);
  const byDate: Record<string, Attendance> = {};
  const absent = new Set(['2026-11-04', '2026-11-12', '2026-11-20']);
  for (const k of monthDays('2026-11')) {
    if (dowOfKey(k) === 0 || absent.has(k)) continue;
    byDate[k] = att(k);
  }
  const s = monthSummary(emp(), '2026-11', byDate, settings, now);
  assert.equal(s.present, 22);
  assert.equal(s.off, 5);
  assert.equal(s.absent, 3);
  assert.equal(s.half, 0);
  assert.equal(s.dayRate, 400);
  assert.equal(s.deduction, 1200);
  assert.equal(s.net, 10800);
  assert.equal(s.running, false);
});

test('salary: half days, paid leave and admin overrides', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) {
    if (dowOfKey(k) === 0) continue;
    byDate[k] = att(k);
  }
  byDate['2026-11-03'] = att('2026-11-03', { outAt: keyToMs('2026-11-03', 11, 0) }); // half
  byDate['2026-11-04'] = att('2026-11-04', { inAt: null, outAt: null, adminStatus: 'leave' });
  byDate['2026-11-05'] = att('2026-11-05', { adminStatus: 'absent' });
  const s = monthSummary(emp(), '2026-11', byDate, settings, now);
  assert.equal(s.half, 1);
  assert.equal(s.leave, 1);
  assert.equal(s.absent, 1);
  assert.equal(s.deduction, 600); // 1 absent (400) + half day (200)
  assert.equal(s.net, 11400);
  assert.equal(s.leaveUsed, 1.5);
  assert.equal(s.cutDays, 1.5);
});

test('salary: joining mid-month pays only from the joining date', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const e = emp({ joinDate: '2026-11-16' });
  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) {
    if (k < '2026-11-16' || dowOfKey(k) === 0) continue;
    byDate[k] = att(k);
  }
  const s = monthSummary(e, '2026-11', byDate, settings, now);
  assert.equal(s.notJoined, 15);
  assert.equal(s.absent, 0);
  assert.equal(s.deduction, 0);
  assert.equal(s.net, 6000); // 15 of 30 days
});

test('salary: a running month pays only the days that are over, day by day', () => {
  // 10 Dec 2026, 2 pm. Rahul came every working day except the 3rd, and has not come yet today.
  const now = keyToMs('2026-12-10', 14, 0);
  const byDate: Record<string, Attendance> = {};
  for (const k of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09']) {
    byDate[k] = att(k);
  }
  const s = monthSummary(emp({ salary: 15500 }), '2026-12', byDate, settings, now);
  assert.equal(s.running, true);
  assert.equal(s.absent, 1); // only the 3rd; today is "waiting", not absent
  assert.equal(s.present, 7);
  assert.equal(s.off, 1); // the 6th
  assert.equal(s.dayRate, 500);
  assert.equal(s.deduction, 500);
  // The 10th has not finished and the 11th to the 31st have not come: 22 days are not earned yet.
  assert.equal(s.notOver, 22);
  assert.equal(s.paidDays, 8); // nine days are over, one of them cut
  assert.equal(s.net, 4000);
  assert.equal(notOverCut(s), 11000);
  // The whole month, once it is over, is the salary again.
  const after = monthSummary(emp({ salary: 15500 }), '2026-12', byDate, settings, keyToMs('2027-01-02', 10, 0));
  assert.equal(after.notOver, 0);
  assert.equal(notOverCut(after), 0);
  assert.equal(after.running, false);
});

test('salary never goes below zero', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const noOffs: Settings = { ...settings, weeklyOff: [] };
  const s = monthSummary(emp(), '2026-11', {}, noOffs, now);
  assert.equal(s.absent, 30);
  assert.equal(s.net, 0);
});

// ---------- daily rows ----------

test('daily rows skip unapproved staff and people who had not joined', () => {
  const now = keyToMs('2026-12-08', 20, 0);
  const emps = [
    emp({ id: 'a', name: 'Sonu' }),
    emp({ id: 'b', name: 'Amit', status: 'pending' }),
    emp({ id: 'c', name: 'Babu', joinDate: '2026-12-09' }),
    emp({ id: 'd', name: 'Deepak' }),
  ];
  const rows = buildDayRows(emps, { a: att('2026-12-08', { empId: 'a', name: 'Sonu' }) }, '2026-12-08', settings, now);
  assert.deepEqual(rows.map((r) => r.emp.name), ['Deepak', 'Sonu']);
  const t = dayTotals(rows);
  assert.equal(t.total, 2);
  assert.equal(t.present, 1);
  assert.equal(t.waiting, 1);
});

// ---------- zone tracker ----------

test('tracker: walking out is confirmed only after staying out', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  let st = newTrackState('2026-12-08', t0);
  let r = stepTracker(st, north(20, t0 + 60_000), zone);
  assert.equal(r.events.length, 0);
  r = stepTracker(r.state, north(300, t0 + 120_000), zone);
  assert.equal(r.events.length, 0, 'one outside reading is not enough');
  assert.equal(r.state.candSince, t0 + 120_000);
  r = stepTracker(r.state, north(320, t0 + 180_000), zone);
  assert.equal(r.events.length, 0, '60 s is still under the 90 s confirm time');
  r = stepTracker(r.state, north(350, t0 + 240_000), zone);
  assert.deepEqual(r.events, [{ type: 'exit', at: t0 + 120_000 }]);
  assert.equal(r.state.outside, true);
  assert.deepEqual(r.state.outs, [{ l: t0 + 120_000, r: null }]);

  // comes back 25 minutes after first being seen outside (readings every minute meanwhile)
  for (let m = 5; m < 26; m++) r = stepTracker(r.state, north(400, t0 + m * 60_000), zone);
  r = stepTracker(r.state, north(40, t0 + 120_000 + 25 * 60_000), zone);
  assert.deepEqual(r.events, [{ type: 'return', at: t0 + 120_000 + 25 * 60_000, durMin: 25 }]);
  assert.equal(r.state.outside, false);
  assert.equal(r.state.outs[0].r, t0 + 120_000 + 25 * 60_000);
});

test('tracker: only a sharp reading moves the dot on the map', () => {
  const t0 = keyToMs('2026-12-08', 10, 0);
  let r = stepTracker(newTrackState('2026-12-08', t0), north(20, t0 + 60_000, 15), zone);
  const spot = [r.state.lastLat, r.state.lastLng];
  assert.ok(spot[0] != null && spot[1] != null);
  // A guess from a phone tower, 1.5 km off and vague: the phone is heard from, the dot stays put.
  r = stepTracker(r.state, north(1500, t0 + 120_000, 900), zone);
  assert.deepEqual([r.state.lastLat, r.state.lastLng], spot);
  assert.equal(r.state.lastTickAt, t0 + 120_000);
  // A sharp reading somewhere else moves it.
  r = stepTracker(r.state, north(60, t0 + 180_000, 12), zone);
  assert.notDeepEqual([r.state.lastLat, r.state.lastLng], spot);
});

test('tracker: indoor GPS wander does not raise a false alarm', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  let st = newTrackState('2026-12-08', t0);
  // Readings 130-160 m away but each only good to 80 m: could still be inside a 100 m zone.
  for (let i = 1; i <= 10; i++) {
    const r = stepTracker(st, north(130 + (i % 4) * 10, t0 + i * 60_000, 80), zone);
    assert.equal(r.events.length, 0);
    st = r.state;
  }
  assert.equal(st.outside, false);
  // A single far-off jump followed by a normal reading is forgotten.
  let r = stepTracker(st, north(500, t0 + 11 * 60_000, 20), zone);
  r = stepTracker(r.state, north(30, t0 + 12 * 60_000, 20), zone);
  r = stepTracker(r.state, north(500, t0 + 13 * 60_000, 20), zone);
  assert.equal(r.events.length, 0);
  assert.equal(r.state.outside, false);
});

test('tracker: very vague readings are ignored but still count as contact', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  const st = newTrackState('2026-12-08', t0);
  const r = stepTracker(st, north(900, t0 + 60_000, 400), zone);
  assert.equal(r.events.length, 0);
  assert.equal(r.state.candSince, null);
  assert.equal(r.state.lastTickAt, t0 + 60_000);
});

test('tracker: hovering at the edge does not flip-flop', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  let st = newTrackState('2026-12-08', t0);
  let r = stepTracker(st, north(200, t0 + 60_000), zone);
  r = stepTracker(r.state, north(200, t0 + 160_000), zone);
  assert.equal(r.state.outside, true);
  // 115 m: nearer, but not within radius + slack, so still out
  r = stepTracker(r.state, north(115, t0 + 220_000), zone);
  assert.equal(r.state.outside, true);
  assert.equal(r.events.length, 0);
  // 105 m: within the 10 m slack, back in
  r = stepTracker(r.state, north(105, t0 + 280_000), zone);
  assert.equal(r.state.outside, false);
  // 108 m with 10 m accuracy is not "surely outside" (needs > 110), so no new exit starts
  r = stepTracker(r.state, north(108, t0 + 340_000), zone);
  assert.equal(r.state.candSince, null);
});

test('tracker: silence is added to the no-signal total', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  const st = newTrackState('2026-12-08', t0);
  let r = stepTracker(st, north(10, t0 + 5 * 60_000), zone);
  assert.equal(r.state.gapMin, 0, '5 minutes is normal');
  r = stepTracker(r.state, north(10, t0 + 50 * 60_000), zone);
  assert.equal(r.state.gapMin, 45);
});

test('tracker: a long silence is reported to the admin once, a short one is not', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  const st = newTrackState('2026-12-08', t0);
  // 12 minutes: added to the total, but not worth an alert
  let r = stepTracker(st, north(10, t0 + 12 * 60_000), zone);
  assert.equal(r.state.gapMin, 12);
  assert.equal(r.events.length, 0);
  // then 40 minutes of nothing (location off), and back inside: one alert with from/to
  r = stepTracker(r.state, north(10, t0 + 52 * 60_000), zone);
  assert.deepEqual(r.events, [{ type: 'gap', from: t0 + 12 * 60_000, at: t0 + 52 * 60_000, durMin: 40 }]);
  assert.equal(r.state.gapMin, 52);
  r = stepTracker(r.state, north(10, t0 + 53 * 60_000), zone);
  assert.equal(r.events.length, 0, 'normal readings again, no repeat');
  // back after silence but outside: the gap is reported, and leaving is still judged as usual
  r = stepTracker(r.state, north(400, t0 + 80 * 60_000), zone);
  assert.deepEqual(r.events.map((e) => e.type), ['gap']);
  r = stepTracker(r.state, north(400, t0 + 82 * 60_000), zone);
  assert.deepEqual(r.events.map((e) => e.type), ['exit']);
});

test('tracker: fake GPS is reported once', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  const st = newTrackState('2026-12-08', t0);
  let r = stepTracker(st, north(10, t0 + 60_000, 10, true), zone);
  assert.deepEqual(r.events, [{ type: 'mock', at: t0 + 60_000 }]);
  r = stepTracker(r.state, north(10, t0 + 120_000, 10, true), zone);
  assert.equal(r.events.length, 0);
  assert.equal(r.state.mock, true);
});

test('tracker: outs list is capped', () => {
  const t0 = keyToMs('2026-12-08', 9, 0);
  let st = newTrackState('2026-12-08', t0);
  let t = t0;
  for (let i = 0; i < TRACK_CONFIG.maxOuts + 5; i++) {
    t += 60_000;
    st = stepTracker(st, north(300, t), zone).state;
    t += 100_000;
    st = stepTracker(st, north(300, t), zone).state;
    t += 60_000;
    st = stepTracker(st, north(10, t), zone).state;
  }
  assert.equal(st.outs.length, TRACK_CONFIG.maxOuts);
});

// ---------- punch check ----------

test('punch is allowed only inside the zone', () => {
  assert.equal(punchCheck(north(40, 0, 10), zone).ok, true);
  assert.equal(punchCheck(north(100, 0, 5), zone).ok, true);
  assert.deepEqual(punchCheck(north(250, 0, 10), zone), { ok: false, dist: 250, index: 0, reason: 'outside' });
  // 130 m away with 40 m uncertainty: given the benefit of the doubt
  assert.equal(punchCheck(north(130, 0, 40), zone).ok, true);
  // but uncertainty never buys more than 50 m
  assert.equal(punchCheck(north(170, 0, 120), zone).reason, 'outside');
  assert.equal(punchCheck(north(10, 0, 10, true), zone).reason, 'mock');
  assert.equal(punchCheck(north(10, 0, 500), zone).reason, 'vague');
});

// ---------- two canteens ----------

/** A second canteen 2 km north of the first. */
const far = north(2000, 0);
const zone2: Zone = { lat: far.lat, lng: far.lng, radius: 100, name: 'Station wali' };

test('canteens: punch works at either, and says which', () => {
  assert.deepEqual(punchCheck(north(30, 0, 10), [zone, zone2]), { ok: true, dist: 30, index: 0 });
  assert.deepEqual(punchCheck(north(1990, 0, 10), [zone, zone2]), { ok: true, dist: 10, index: 1 });
  // half way between: outside both, distance to the nearer one
  const mid = punchCheck(north(1000, 0, 10), [zone, zone2]);
  assert.equal(mid.ok, false);
  assert.equal(mid.reason, 'outside');
  assert.ok(Math.abs(mid.dist - 1000) <= 1, `about 1000 m, got ${mid.dist}`);
});

test('canteens: being sent from one to the other is one trip out, not a lost day', () => {
  const t0 = keyToMs('2026-12-08', 11, 0);
  let st = newTrackState('2026-12-08', t0);
  const both = [zone, zone2];
  st = stepTracker(st, north(20, t0 + 60_000), both).state;
  // on the road
  let r = stepTracker(st, north(800, t0 + 2 * 60_000), both);
  r = stepTracker(r.state, north(1200, t0 + 4 * 60_000), both);
  assert.deepEqual(r.events, [{ type: 'exit', at: t0 + 2 * 60_000 }]);
  // reaches the second canteen: back inside
  r = stepTracker(r.state, north(1980, t0 + 9 * 60_000), both);
  assert.deepEqual(r.events, [{ type: 'return', at: t0 + 9 * 60_000, durMin: 7 }]);
  assert.equal(r.state.outside, false);
  // moving about inside the second canteen raises nothing
  for (let m = 10; m < 20; m++) {
    r = stepTracker(r.state, north(1950 + (m % 3) * 20, t0 + m * 60_000), both);
    assert.equal(r.events.length, 0);
  }
});

test('canteens: settings list only the canteens that are set', () => {
  assert.deepEqual(cafeZones({ zone: null, zone2: null }), []);
  assert.deepEqual(cafeZones({ zone, zone2: null }).map((z) => z.site), [1]);
  assert.deepEqual(cafeZones({ zone, zone2 }).map((z) => z.site), [1, 2]);
  assert.deepEqual(cafeZones({ zone: null, zone2 }).map((z) => z.site), [2]);
});

// ---------- report text ----------

test('daily report text', () => {
  const d = '2026-12-08';
  const now = keyToMs(d, 22, 0);
  const emps = [emp({ id: 'a', name: 'Rahul' }), emp({ id: 'b', name: 'Sonu' }), emp({ id: 'c', name: 'Amit' })];
  const rows = buildDayRows(
    emps,
    {
      a: att(d, {
        empId: 'a',
        inAt: keyToMs(d, 9, 2),
        outAt: keyToMs(d, 18, 10),
        outs: [
          { l: keyToMs(d, 11, 0), r: keyToMs(d, 11, 20) },
          { l: keyToMs(d, 15, 0), r: keyToMs(d, 15, 15) },
        ],
      }),
      b: att(d, { empId: 'b', name: 'Sonu', inAt: keyToMs(d, 9, 40), outAt: null }),
    },
    d,
    settings,
    now
  );
  const text = dailyReportText(d, rows, 'Cafeteria');
  assert.match(text, /\*Cafeteria - 08 Dec 2026, Tue\*/);
  assert.match(text, /Aaye: 2\/3 \| Absent: 1 \| Late: 1/);
  assert.match(text, /Rahul: Punch In 9:02 AM, Punch Out 6:10 PM \(9 gh 8 min\) \| Bahar: 2 baar, 35 min/);
  assert.match(text, /Sonu: Punch In 9:40 AM \(LATE\), Punch Out nahi kiya/);
  // the same report made while that day is still running: he is on duty, not someone who forgot Punch Out
  assert.match(dailyReportText(d, rows, 'Cafeteria', now), /Sonu: Punch In 9:40 AM \(LATE\), abhi duty par/);
  assert.match(
    dailyReportText(d, rows, 'Cafeteria', now + 3 * 60 * 60 * 1000),
    /Sonu: Punch In 9:40 AM \(LATE\), Punch Out nahi kiya/
  );
  assert.match(text, /Amit: Abhi nahi aaye/);
});

test('monthly report text totals what is payable', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) {
    if (dowOfKey(k) === 0 || k === '2026-11-04') continue;
    byDate[k] = att(k);
  }
  const a = monthSummary(emp({ name: 'Rahul' }), '2026-11', byDate, settings, now);
  const b = monthSummary(emp({ id: 'e2', name: 'Sonu', salary: 9000 }), '2026-11', byDate, settings, now);
  const text = monthlyReportText('2026-11', [a, b], 'Cafeteria');
  assert.match(text, /Nov 2026 salary report/);
  assert.match(text, /Rahul \(₹12,000\)/);
  assert.match(text, /Kata: ₹400 \| Bana: ₹11,600/);
  assert.match(text, /Kata: ₹300 \| Bana: ₹8,700/);
  assert.match(text, /Kul salary: ₹20,300/);
  assert.doesNotMatch(text, /Abhi dena baaki/);
});

test('canteens: reports are split by canteen, with totals for each', () => {
  const d = '2026-12-08';
  const now = keyToMs(d, 22, 0);
  const emps = [
    emp({ id: 'a', name: 'Rahul', site: 1 }),
    emp({ id: 'b', name: 'Sonu', site: 2 }),
    emp({ id: 'c', name: 'Amit', site: 2 }),
  ];
  const rows = buildDayRows(
    emps,
    {
      a: att(d, { empId: 'a', inAt: keyToMs(d, 9, 0), outAt: keyToMs(d, 17, 0), site: 1 }),
      // Sonu works at Sport Complex but was sent to Cafeteria today
      b: att(d, { empId: 'b', name: 'Sonu', inAt: keyToMs(d, 9, 5), outAt: keyToMs(d, 17, 0), site: 1 }),
    },
    d,
    settings,
    now
  );
  const text = dailyReportText(d, rows, 'Meri Duty', now, settings);
  assert.match(text, /\*Cafeteria\* \(Aaye: 1\/1\)\nRahul: Punch In 9:00 AM/);
  assert.match(
    text,
    /\*Sport Complex\* \(Aaye: 1\/2\)\nAmit: Abhi nahi aaye\nSonu: Punch In 9:05 AM, Punch Out 5:00 PM \(JALDI\) \(7 gh 55 min\) \| Punch In: Cafeteria/
  );
  assert.doesNotMatch(text, /Rahul.*Punch In: Cafeteria/, 'no note when Punch In was at their own canteen');
  // one canteen only: no headings
  const one = dailyReportText(d, rows.filter((r) => r.emp.site === 2), 'Meri Duty - Sport Complex', now, settings);
  assert.doesNotMatch(one, /\*Sport Complex\*/);
  assert.match(one, /^\*Meri Duty - Sport Complex - /);

  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) if (dowOfKey(k) !== 0) byDate[k] = att(k);
  const sums = [
    monthSummary(emps[0], '2026-11', byDate, settings, now),
    monthSummary({ ...emps[1], salary: 9000 }, '2026-11', byDate, settings, now),
  ];
  const month = monthlyReportText('2026-11', sums, 'Meri Duty', {}, settings);
  assert.match(month, /\*Cafeteria\* \(1 log, salary ₹12,000\)\nRahul/);
  assert.match(month, /\*Sport Complex\* \(1 log, salary ₹9,000\)\nSonu/);
  assert.match(month, /Kul salary: ₹21,000/);
  const pay = paymentListText('2026-11', sums, 'Meri Duty', {}, settings);
  assert.match(pay, /\*Cafeteria\*\n1\. Rahul - ₹12,000/);
  assert.match(pay, /\*Sport Complex\*\n2\. Sonu - ₹9,000/);
});

test('canteens: names, and a renamed canteen', () => {
  assert.equal(siteName(settings, 1), 'Cafeteria');
  assert.equal(siteName(settings, 2), 'Sport Complex');
  assert.equal(siteName(settings, null), '');
  assert.equal(siteName(settings, 3), 'Delhi');
  assert.equal(siteName(settings, 4), 'Sonipat');
  // a name left blank falls back to the canteen's number
  assert.equal(siteName({ siteNames: ['Main', ' ', 'C', 'D'] }, 2), 'Canteen 2');
  assert.equal(awayLine(settings, 2, 1), 'Punch In: Cafeteria');
  assert.equal(awayLine(settings, 1, 1), '');
  assert.equal(awayLine(settings, null, 1), '');
});

// ---------- chhutti: the staff ask, the admin answers ----------

function leaveReq(over: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: 'l1',
    empId: 'e1',
    name: 'Rahul',
    site: 1,
    from: '2026-12-10',
    to: '2026-12-10',
    reason: '',
    status: 'pending',
    paid: false,
    createdAt: null,
    decidedAt: null,
    ...over,
  };
}

test('chhutti: the days a request covers, and how many', () => {
  assert.deepEqual(leaveDates('2026-12-10', '2026-12-10'), ['2026-12-10']);
  assert.deepEqual(leaveDates('2026-11-29', '2026-12-02'), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  assert.equal(leaveDayCount(leaveReq({ from: '2026-12-10', to: '2026-12-12' })), 3);
  // A backwards range covers nothing, so nothing can be written by mistake.
  assert.deepEqual(leaveDates('2026-12-12', '2026-12-10'), []);
});

test('chhutti: two requests for the same days clash', () => {
  const a = { from: '2026-12-10', to: '2026-12-12' };
  assert.equal(leaveOverlaps(a, { from: '2026-12-12', to: '2026-12-14' }), true);
  assert.equal(leaveOverlaps(a, { from: '2026-12-08', to: '2026-12-10' }), true);
  assert.equal(leaveOverlaps(a, { from: '2026-12-13', to: '2026-12-14' }), false);
  assert.equal(leaveOverlaps(a, { from: '2026-12-08', to: '2026-12-09' }), false);
});

test('chhutti: only the requests that still stand block a new one', () => {
  const today = '2026-12-07';
  const list = [
    leaveReq({ id: 'old', from: '2026-12-01', to: '2026-12-02', status: 'approved' }),
    leaveReq({ id: 'no', from: '2026-12-10', to: '2026-12-11', status: 'rejected' }),
    leaveReq({ id: 'gone', from: '2026-12-15', to: '2026-12-15', status: 'cancelled' }),
    leaveReq({ id: 'live', from: '2026-12-20', to: '2026-12-21', status: 'pending' }),
  ];
  assert.deepEqual(
    liveLeaves(list, today).map((r) => r.id),
    ['live']
  );
  // A day already asked for cannot be asked for again…
  assert.equal(leaveProblem('2026-12-21', '2026-12-22', today, list), 'overlap');
  // …but days a rejected or cancelled request once covered are free.
  assert.equal(leaveProblem('2026-12-10', '2026-12-15', today, list), null);
});

test('chhutti: a request has to be for days that make sense', () => {
  const today = '2026-12-07';
  assert.equal(leaveProblem(today, today, today, []), null);
  assert.equal(leaveProblem('2026-12-06', '2026-12-06', today, []), 'past');
  assert.equal(leaveProblem('2026-12-08', '2026-12-22', today, []), null);
  assert.equal(leaveProblem('2026-12-08', '2026-12-23', today, []), 'too-long');
  assert.equal(leaveProblem(addDays(today, LEAVE_AHEAD_DAYS), addDays(today, LEAVE_AHEAD_DAYS), today, []), null);
  assert.equal(leaveProblem(addDays(today, LEAVE_AHEAD_DAYS + 1), addDays(today, LEAVE_AHEAD_DAYS + 1), today, []), 'too-far');
});

test('chhutti: how a request reads on screen', () => {
  setLang('hinglish');
  assert.equal(leaveLineText(leaveReq()), '10 Dec, 1 din');
  assert.equal(leaveLineText(leaveReq({ to: '2026-12-12' })), '10 Dec se 12 Dec tak, 3 din');
  assert.equal(leaveStatusLabel(leaveReq()), 'Jawab ka intezaar');
  assert.equal(leaveStatusLabel(leaveReq({ status: 'approved' })), 'Mil gayi');
  assert.equal(leaveStatusLabel(leaveReq({ status: 'approved', paid: true })), 'Mil gayi, paisa nahi katega');
  assert.equal(leaveStatusLabel(leaveReq({ status: 'rejected' })), 'Reject kar diya');
});

test('chhutti: granted days land on the salary the way the admin chose', () => {
  const now = keyToMs('2026-11-30', 23, 0);
  const e = emp({ salary: 30000 });
  // 10 Nov and 11 Nov off. As plain chhutti they are marked absent, as paid chhutti they are 'leave'.
  const asLeave = november({ '2026-11-10': att('2026-11-10', { inAt: null, outAt: null, adminStatus: 'absent' }), '2026-11-11': att('2026-11-11', { inAt: null, outAt: null, adminStatus: 'absent' }) });
  const paid = november({ '2026-11-10': att('2026-11-10', { inAt: null, outAt: null, adminStatus: 'leave' }), '2026-11-11': att('2026-11-11', { inAt: null, outAt: null, adminStatus: 'leave' }) });
  // 2 free days a month: plain chhutti uses them up, so nothing is cut this time either.
  const plain = monthSummary(e, '2026-11', asLeave, cafeRule, now);
  assert.equal(plain.absent, 2);
  assert.equal(plain.leaveUsed, 2);
  assert.equal(Math.round(plain.deduction), 0);
  const free = monthSummary(e, '2026-11', paid, cafeRule, now);
  assert.equal(free.leave, 2);
  assert.equal(free.leaveUsed, 0);
  assert.equal(Math.round(free.net), 30000);
  // A third plain day goes past the allowance and is cut; a paid one never is.
  const three = november({
    '2026-11-10': att('2026-11-10', { inAt: null, outAt: null, adminStatus: 'absent' }),
    '2026-11-11': att('2026-11-11', { inAt: null, outAt: null, adminStatus: 'absent' }),
    '2026-11-12': att('2026-11-12', { inAt: null, outAt: null, adminStatus: 'absent' }),
  });
  assert.equal(Math.round(monthSummary(e, '2026-11', three, cafeRule, now).deduction), 1000);
});

test('chhutti: a day granted before it arrives does not count until it comes', () => {
  const e = emp();
  // Granted on 7 Dec for 20 Dec: the sheet has the marking, but the day is still 'future'.
  const marked = att('2026-12-20', { inAt: null, outAt: null, adminStatus: 'leave' });
  assert.equal(dayStatus(e, '2026-12-20', marked, settings, keyToMs('2026-12-07', 12, 0)), 'future');
  assert.equal(dayStatus(e, '2026-12-20', marked, settings, keyToMs('2026-12-20', 12, 0)), 'leave');
});

test('joining mid-month: the unpaid days before joining add up with the rest', () => {
  const now = keyToMs('2026-12-31', 23, 0);
  const e = emp({ id: 'j', name: 'Sonu', salary: 9000, joinDate: '2026-12-07' });
  const byDate: Record<string, Attendance> = {};
  for (let d = 7; d <= 31; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    if (d === 10) continue; // one absent day
    byDate[k] = att(k, { empId: 'j', inAt: keyToMs(k, 9, 0), outAt: keyToMs(k, 18, 0) });
  }
  const s = monthSummary(e, '2026-12', byDate, settings, now);
  assert.equal(s.notJoined, 6);
  assert.equal(s.absent, 1);
  assert.equal(Math.round(s.net), 6968); // 9000 / 31 * 24
  assert.equal(Math.round(s.deduction), 290);
  assert.equal(notJoinedCut(s), 1742);
  assert.equal(Math.round(s.emp.salary) - notJoinedCut(s) - Math.round(s.deduction), Math.round(s.net));
});

// ---------- jaldi jaana hai ----------

function early(status: EarlyOut['status'], date = '2026-12-10'): EarlyOut {
  return {
    id: earlyId('e1', date),
    empId: 'e1',
    name: 'Rahul',
    site: null,
    date,
    reason: 'tabiyat theek nahi hai',
    status,
    createdAt: null,
    decidedAt: null,
  };
}

test('jaldi jaana: duty khatam hone se pehle Punch Out ke liye admin ki haan chahiye', () => {
  const at = (h: number, m: number) => keyToMs('2026-12-10', h, m);
  // Before the finishing time, permission is needed; after it, nobody is asked anything.
  assert.equal(needsPermission('18:00', at(17, 30)), true);
  assert.equal(needsPermission('18:00', at(18, 0)), false);
  assert.equal(needsPermission('18:00', at(21, 0)), false);
  // No finishing time set in Settings: then nobody is "early".
  assert.equal(needsPermission('', at(9, 0)), false);
  assert.equal(needsPermission('kabhi bhi', at(9, 0)), false);

  assert.deepEqual(canPunchOut('18:00', at(18, 30), null), { ok: true });
  assert.deepEqual(canPunchOut('', at(9, 0), null), { ok: true });
  assert.deepEqual(canPunchOut('18:00', at(15, 0), null), { ok: false, why: 'ask' });
  assert.deepEqual(canPunchOut('18:00', at(15, 0), early('pending')), { ok: false, why: 'waiting' });
  assert.deepEqual(canPunchOut('18:00', at(15, 0), early('rejected')), { ok: false, why: 'refused' });
  assert.deepEqual(canPunchOut('18:00', at(15, 0), early('approved')), { ok: true });
  // A yes is for that day only; the next day starts clean.
  assert.deepEqual(canPunchOut('18:00', at(15, 0), liveEarly([early('approved', '2026-12-09')], '2026-12-10')), {
    ok: false,
    why: 'ask',
  });
  // A request taken back counts as no request at all.
  assert.equal(liveEarly([early('cancelled')], '2026-12-10'), null);
  assert.equal(liveEarly([early('approved')], '2026-12-10')?.status, 'approved');
  assert.equal(earlyId('e1', '2026-12-10'), 'e1_2026-12-10');
});

test('roz ka hisaab: din-ba-din ka paisa jodkar wahi salary banti hai', () => {
  // 11 Dec 2026, 10 am. Came on the 1st, 2nd, 4th, 5th, 7th, 8th, 9th and 10th; not on the 3rd.
  const now = keyToMs('2026-12-11', 10, 0);
  const byDate: Record<string, Attendance> = {};
  for (const k of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']) {
    byDate[k] = att(k);
  }
  const e = emp({ salary: 15500 });

  // The cafe's rule: two days of chhutti a month are free, and there is no weekly off.
  const s = monthSummary(e, '2026-12', byDate, cafeRule, now);
  const rows = dayByDayPay(s, cafeRule);
  assert.equal(rows.length, 10); // the 1st to the 10th are over; today has not been punched yet
  assert.equal(rows[0].date, '2026-12-01');
  assert.equal(rows[0].amount, 500);
  assert.equal(rows[9].total, 5000);
  const missed = rows.find((r) => r.date === '2026-12-03')!;
  assert.equal(missed.status, 'absent');
  assert.equal(missed.free, true); // inside the month's free chhutti, so the full day is paid
  assert.equal(missed.amount, 500);
  assert.equal(
    rows.reduce((sum, r) => sum + r.amount, 0),
    s.net
  );

  // With no free chhutti at all, the day that was missed is worth nothing.
  const strict = monthSummary(e, '2026-12', byDate, settings, now);
  const hard = dayByDayPay(strict, settings);
  const gone = hard.find((r) => r.date === '2026-12-03')!;
  assert.equal(gone.amount, 0);
  assert.equal(gone.free, false);
  assert.equal(hard.find((r) => r.date === '2026-12-06')!.status, 'off'); // Sunday: paid
  assert.equal(hard.find((r) => r.date === '2026-12-06')!.amount, 500);
  assert.equal(
    hard.reduce((sum, r) => sum + r.amount, 0),
    strict.net
  );

  // A daily wage pays the days worked and nothing else.
  const byDay: Settings = { ...cafeRule, payMode: 'day' };
  const wage = monthSummary(e, '2026-12', byDate, byDay, now);
  const list = dayByDayPay(wage, byDay);
  assert.equal(list.find((r) => r.date === '2026-12-03')!.amount, 0);
  assert.equal(
    list.reduce((sum, r) => sum + r.amount, 0),
    wage.net
  );
});

// ---------- leave allowance ----------

/** A 30-day month (Nov 2026) with every day present except the ones given. */
function november(over: Record<string, Attendance | null>): Record<string, Attendance> {
  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) byDate[k] = att(k);
  for (const [k, v] of Object.entries(over)) {
    if (v) byDate[k] = v;
    else delete byDate[k];
  }
  return byDate;
}
const afterNovember = keyToMs('2026-12-05', 10, 0);

test('leave: 2 days a month are not cut', () => {
  const s = monthSummary(emp(), '2026-11', november({ '2026-11-04': null, '2026-11-12': null }), cafeRule, afterNovember);
  assert.equal(s.absent, 2);
  assert.equal(s.off, 0);
  assert.equal(s.leaveUsed, 2);
  assert.equal(s.leaveFree, 2);
  assert.equal(s.cutDays, 0);
  assert.equal(s.deduction, 0);
  assert.equal(s.net, 12000);
});

test('leave: the third day onwards is cut', () => {
  const three = monthSummary(
    emp(),
    '2026-11',
    november({ '2026-11-04': null, '2026-11-12': null, '2026-11-20': null }),
    cafeRule,
    afterNovember
  );
  assert.equal(three.leaveFree, 2);
  assert.equal(three.cutDays, 1);
  assert.equal(three.deduction, 400);
  assert.equal(three.net, 11600);

  const five = monthSummary(
    emp(),
    '2026-11',
    november({ '2026-11-04': null, '2026-11-05': null, '2026-11-12': null, '2026-11-20': null, '2026-11-21': null }),
    cafeRule,
    afterNovember
  );
  assert.equal(five.cutDays, 3);
  assert.equal(five.net, 10800);
  assert.equal(leaveLine(five), 'Chhutti 5 din: 2 free, 3 ka paisa kata');
});

test('leave: a half day uses up half a day of the allowance', () => {
  const half = (k: string) => att(k, { outAt: keyToMs(k, 11, 0) });
  // 1 absent + 2 half days = 2 days of leave: nothing cut
  const exact = monthSummary(
    emp(),
    '2026-11',
    november({ '2026-11-04': null, '2026-11-10': half('2026-11-10'), '2026-11-11': half('2026-11-11') }),
    cafeRule,
    afterNovember
  );
  assert.equal(exact.leaveUsed, 2);
  assert.equal(exact.deduction, 0);
  // 2 absent + 1 half day = 2.5 days: half a day cut
  const over = monthSummary(
    emp(),
    '2026-11',
    november({ '2026-11-04': null, '2026-11-05': null, '2026-11-10': half('2026-11-10') }),
    cafeRule,
    afterNovember
  );
  assert.equal(over.cutDays, 0.5);
  assert.equal(over.deduction, 200);
  assert.equal(over.net, 11800);
  assert.equal(leaveLine(over), 'Chhutti 2.5 din: 2 free, 0.5 ka paisa kata');
});

test('leave: days the admin marks as paid leave are extra, and "present" by hand is not leave', () => {
  const s = monthSummary(
    emp(),
    '2026-11',
    november({
      '2026-11-03': att('2026-11-03', { inAt: null, outAt: null, adminStatus: 'leave' }),
      '2026-11-04': null,
      '2026-11-05': null,
      '2026-11-06': att('2026-11-06', { inAt: null, outAt: null, adminStatus: 'present' }),
      '2026-11-07': att('2026-11-07', { adminStatus: 'absent' }),
    }),
    cafeRule,
    afterNovember
  );
  assert.equal(s.leave, 1);
  assert.equal(s.absent, 3);
  assert.equal(s.present, 26);
  assert.equal(s.cutDays, 1);
  assert.equal(s.net, 11600);
});

test('leave: in a running month only days that are over use the allowance', () => {
  const now = keyToMs('2026-12-10', 14, 0);
  const byDate: Record<string, Attendance> = {};
  for (const k of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']) {
    byDate[k] = att(k);
  }
  const s = monthSummary(emp({ salary: 15500 }), '2026-12', byDate, cafeRule, now);
  assert.equal(s.absent, 1); // the 3rd; today is still "waiting"
  assert.equal(s.deduction, 0);
  assert.equal(s.paidDays, 9); // the 1st to the 9th are over; the free chhutti covers the 3rd
  assert.equal(s.net, 4500);
  assert.equal(s.running, true);
});

test('holiday: nobody is absent on a holiday, but working on it still counts', () => {
  const withHoliday: Settings = { ...cafeRule, holidays: ['2026-11-12'] };
  const now = afterNovember;
  assert.equal(dayStatus(emp(), '2026-11-12', undefined, withHoliday, now), 'holiday');
  assert.equal(dayStatus(emp(), '2026-11-12', att('2026-11-12'), withHoliday, now), 'present');
  assert.equal(dayStatus(emp({ joinDate: '2026-11-20' }), '2026-11-12', undefined, withHoliday, now), 'na');
  const s = monthSummary(emp(), '2026-11', november({ '2026-11-12': null, '2026-11-13': null }), withHoliday, now);
  assert.equal(s.holiday, 1);
  assert.equal(s.absent, 1);
  assert.equal(s.net, 12000);
  const rows = buildDayRows([emp()], {}, '2026-11-12', withHoliday, now);
  assert.equal(dayTotals(rows).off, 1);
});

// ---------- advance and payment ----------

test('advance is taken out of what is still to be paid', () => {
  const pay: Payroll = {
    empId: 'e1',
    month: '2026-11',
    advances: [
      { id: 'a', date: '2026-11-10', amount: 1000, note: '' },
      { id: 'b', date: '2026-11-22', amount: 500, note: 'dawai' },
    ],
    paid: null,
  };
  assert.equal(advanceTotal(pay), 1500);
  assert.equal(advanceTotal(null), 0);
  assert.equal(amountDue(11600, pay), 10100);
  assert.equal(amountDue(11600.4, null), 11600);
  assert.equal(amountDue(1000, pay), 0, 'never below zero');
});

test('monthly report and payment list show leave, advance and who is paid', () => {
  const a = monthSummary(
    emp({ id: 'a', name: 'Rahul', upiId: 'rahul@okbank' }),
    '2026-11',
    november({ '2026-11-04': null, '2026-11-12': null, '2026-11-20': null }),
    cafeRule,
    afterNovember
  );
  const b = monthSummary(emp({ id: 'b', name: 'Sonu', salary: 9000, accountNumber: '', bankName: '', ifsc: '' }), '2026-11', november({}), cafeRule, afterNovember);
  const pays: Record<string, Payroll> = {
    a: { empId: 'a', month: '2026-11', advances: [{ id: 'x', date: '2026-11-10', amount: 1000, note: '' }], paid: null },
    b: { empId: 'b', month: '2026-11', advances: [], paid: { at: keyToMs('2026-12-03', 11, 0), amount: 9000, via: 'cash' } },
  };
  const report = monthlyReportText('2026-11', [a, b], 'Meri Duty', pays);
  assert.match(report, /\*Meri Duty - Nov 2026 salary report\*/);
  assert.match(report, /Chhutti 3 din: 2 free, 1 ka paisa kata/);
  assert.match(report, /Kata: ₹400 \| Bana: ₹11,600/);
  assert.match(report, /Advance: ₹1,000 \| Dena baaki: ₹10,600/);
  assert.match(report, /Salary de di: 03 Dec/);
  assert.match(report, /Kul salary: ₹20,600/);
  assert.match(report, /Advance diya: ₹1,000/);
  assert.match(report, /Abhi dena baaki: ₹10,600/);

  const list = paymentListText('2026-11', [a, b], 'Meri Duty', pays);
  assert.match(list, /1\. Rahul - ₹10,600\n   UPI: rahul@okbank\n   Test Bank \| A\/C 000011112222 \| IFSC TEST0000001/);
  assert.match(list, /2\. Sonu - ₹9,000 \(de di\)/);
  assert.match(list, /Kul dena: ₹10,600/);

  const slip = salarySlipText(a, pays.a, 'Meri Duty');
  assert.match(slip, /Nov 2026 salary slip/);
  assert.match(slip, /Chhutti ka kata: -₹400/);
  assert.match(slip, /Advance liya: -₹1,000/);
  assert.match(slip, /\*Dena baaki: ₹10,600\*/);
  assert.match(salarySlipText(b, pays.b, 'Meri Duty'), /\*Diya: ₹9,000\* \(03 Dec\)/);
});

// ---------- UPI ----------

test('UPI: reads a payment QR and a typed address', () => {
  assert.deepEqual(parseUpi('upi://pay?pa=rahul.k@okhdfcbank&pn=Rahul%20Kumar&aid=uGICAgIC'), {
    upiId: 'rahul.k@okhdfcbank',
    name: 'Rahul Kumar',
  });
  assert.deepEqual(parseUpi('UPI://PAY?pn=Sonu+Singh&pa=9876543210@YBL&cu=INR'), { upiId: '9876543210@ybl', name: 'Sonu Singh' });
  assert.deepEqual(parseUpi('  amit-12@paytm '), { upiId: 'amit-12@paytm', name: '' });
  assert.equal(parseUpi('upi://pay?pn=No%20Address'), null);
  assert.equal(parseUpi('https://example.com/pay?pa=x@y'), null);
  assert.equal(parseUpi('rahul@gmail.com'), null, 'an email is not a UPI address');
  assert.equal(parseUpi('000201010211'), null);
  assert.equal(isValidUpiId('a@b'), false);
  assert.equal(isValidUpiId('rahul@oksbi'), true);
  assert.equal(isValidUpiId('rahul kumar@oksbi'), false);
});

test('UPI: pay link carries the address, name, amount and note', () => {
  const url = upiPayUrl({ upiId: 'rahul.k@okhdfcbank', name: 'Rahul Kumar', amount: 10600, note: 'Salary Nov 2026' });
  assert.equal(url, 'upi://pay?pa=rahul.k@okhdfcbank&pn=Rahul%20Kumar&am=10600.00&cu=INR&tn=Salary%20Nov%202026');
  assert.deepEqual(parseUpi(url), { upiId: 'rahul.k@okhdfcbank', name: 'Rahul Kumar' });
  assert.equal(upiPayUrl({ upiId: 'x1@ybl', name: '' }), 'upi://pay?pa=x1@ybl&pn=x1@ybl&cu=INR');
});

test('QR code: has the three corner squares and nothing outside the grid', () => {
  const { size, d } = qrPath(upiPayUrl({ upiId: 'rahul.k@okhdfcbank', name: 'Rahul Kumar', amount: 10600 }));
  assert.ok(size >= 21 && (size - 17) % 4 === 0, 'a valid QR size');
  // Each finder pattern starts with a run of 7 dark squares on its first row.
  assert.ok(d.startsWith('M0 0h7v1h-7z'));
  assert.ok(d.includes(`M${size - 7} 0h7v1h-7z`));
  assert.ok(d.includes(`M0 ${size - 7}h7v1h-7z`));
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    assert.ok(Number(m[1]) + Number(m[3]) <= size && Number(m[2]) < size);
  }
});

// ---------- WhatsApp ----------

test('WhatsApp links carry the report text, to a number or to the chat picker', () => {
  const text = '*Meri Duty - 08 Dec*\nAaye: 2/3 | Absent: 1';
  const to = whatsAppLinks(text, '9876543210');
  assert.equal(to.web, 'https://wa.me/919876543210?text=' + encodeURIComponent(text));
  assert.ok(to.app.startsWith('whatsapp://send?phone=919876543210&text='));
  assert.equal(decodeURIComponent(to.web.split('text=')[1]), text);
  const pick = whatsAppLinks(text, '');
  assert.equal(pick.web, 'https://wa.me/?text=' + encodeURIComponent(text));
  assert.ok(pick.app.startsWith('whatsapp://send?text='));
  assert.equal(cleanMobile('+91 98765 43210'), '9876543210');
  assert.equal(cleanMobile('09876543210'), '9876543210');
  assert.equal(cleanMobile('12345'), null);
  assert.equal(cleanMobile('1234567890'), null);
});

// ---------- a newer app file ----------

const APK = 'https://expo.dev/artifacts/eas/abc.apk';

test('new app: only a phone with an older app file is offered the download', () => {
  const shared: Settings = { ...DEFAULT_SETTINGS, newAppCode: 10, newAppUrl: APK };
  assert.equal(newAppLink(shared, 9), APK);
  // The phone that already has it, and any newer one, is left alone.
  assert.equal(newAppLink(shared, 10), null);
  assert.equal(newAppLink(shared, 11), null);
  // Nothing published yet, and a browser that cannot read its own version.
  assert.equal(newAppLink(DEFAULT_SETTINGS, 9), null);
  assert.equal(newAppLink(shared, 0), null);
});

test('new app: a link is opened only when it is a plain https address', () => {
  assert.equal(safeApkUrl('  ' + APK + ' '), APK);
  assert.equal(safeApkUrl('http://expo.dev/a.apk'), '');
  assert.equal(safeApkUrl('javascript:alert(1)'), '');
  assert.equal(safeApkUrl(''), '');
  assert.equal(safeApkUrl(null), '');
  // A rubbish link in the database leaves the phone with no button, rather than a broken one.
  assert.equal(newAppLink({ ...DEFAULT_SETTINGS, newAppCode: 10, newAppUrl: 'kuch bhi' }, 9), null);
});

test('new app: the admin is asked for the link only while their own app is the newest', () => {
  assert.equal(canShareApp(DEFAULT_SETTINGS, 10), true);
  assert.equal(canShareApp({ ...DEFAULT_SETTINGS, newAppCode: 9, newAppUrl: APK }, 10), true);
  assert.equal(canShareApp({ ...DEFAULT_SETTINGS, newAppCode: 10, newAppUrl: APK }, 10), false);
  assert.equal(canShareApp(DEFAULT_SETTINGS, 0), false);
});

test('new app: the phone reads its own versionCode, or admits it does not know', () => {
  assert.equal(installedCode('9'), 9);
  assert.equal(installedCode(' 10 '), 10);
  assert.equal(installedCode(null), 0);
  assert.equal(installedCode('1.2.3'), 0);
  assert.equal(installedCode('abc'), 0);
});

test("canteen hours: each canteen's own timing decides late", () => {
  // Canteen 1 opens at seven, canteen 2 at ten; the cafe-wide timing is 09:00-18:00.
  const perSite: Settings = {
    ...settings,
    siteShifts: [
      { start: '07:00', end: '16:00' },
      { start: '10:00', end: '' },
      { start: '', end: '' },
      { start: 'kabhi bhi', end: '' },
    ],
  };
  const nine = att('2026-12-08', { inAt: keyToMs('2026-12-08', 9, 0) });
  assert.deepEqual(shiftOf(emp({ site: 1 }), perSite), { start: '07:00', end: '16:00' });
  // An empty end falls through to the cafe's, so one field can be set without the other.
  assert.deepEqual(shiftOf(emp({ site: 2 }), perSite), { start: '10:00', end: '18:00' });
  assert.deepEqual(shiftOf(emp({ site: 3 }), perSite), { start: '09:00', end: '18:00' });
  // Rubbish in a canteen's field is ignored, exactly as in a person's own field.
  assert.deepEqual(shiftOf(emp({ site: 4 }), perSite), { start: '09:00', end: '18:00' });
  assert.equal(isLate(nine, perSite, emp({ site: 1 })), true);
  assert.equal(isLate(nine, perSite, emp({ site: 2 })), false);
  assert.equal(isLate(nine, perSite, emp({ site: 3 })), false);
  // With no canteen chosen, and with no settings of its own, the cafe-wide timing stands.
  assert.deepEqual(shiftOf(emp(), perSite), { start: '09:00', end: '18:00' });
  assert.deepEqual(shiftOf(null, settings), { start: '09:00', end: '18:00' });
  assert.equal(isLate(nine, settings), false);
  assert.equal(isLate(att('2026-12-08', { inAt: keyToMs('2026-12-08', 10, 0) }), settings), true);
});

test('chhutti: the first two days a month are free, the rest are cut by themselves', () => {
  const now = keyToMs('2026-12-11', 10, 0);
  const e = emp({ salary: 12000 });
  const dayRate = 12000 / 31;
  // Came in every day of the month so far, so the whole allowance is still there.
  const came: Record<string, Attendance> = {};
  for (const k of monthDays('2026-12')) {
    if (k <= '2026-12-11') came[k] = att(k);
  }

  // Five days asked for, no leave taken yet this month: two free, three cut.
  const five = leaveCost({ from: '2026-12-14', to: '2026-12-18' }, e, came, cafeRule, now);
  assert.equal(five.free, 2);
  assert.equal(five.cut, 3);
  assert.equal(five.amount, Math.round(3 * dayRate));

  // One day already missed this month eats into the same allowance.
  const missed = { ...came, '2026-12-03': att('2026-12-03', { adminStatus: 'absent' }) };
  const after = leaveCost({ from: '2026-12-14', to: '2026-12-16' }, e, missed, cafeRule, now);
  assert.equal(after.free, 1);
  assert.equal(after.cut, 2);

  // The allowance is per month, so a leave crossing into January gets January's two days as well.
  const over = leaveCost({ from: '2026-12-30', to: '2027-01-02' }, e, came, cafeRule, now);
  assert.equal(over.free, 4);
  assert.equal(over.cut, 0);

  // On a daily wage there is no allowance: every day off is a day unpaid.
  const daily: Settings = { ...cafeRule, payMode: 'day' };
  const roz = leaveCost({ from: '2026-12-14', to: '2026-12-16' }, e, came, daily, now);
  assert.equal(roz.free, 0);
  assert.equal(roz.cut, 3);

  // The figure the admin is shown says what will happen in each case.
  assert.match(leaveCostText(five), /2 din free, 3 din ka paisa katega/);
  assert.match(leaveCostText(over), /paisa nahi katega/);
  assert.match(leaveCostText(roz), /3 din ka paisa katega/);
});

test('daily wage: only the days worked are paid', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const daily: Settings = { ...settings, payMode: 'day' };
  const byDate: Record<string, Attendance> = {};
  const absent = new Set(['2026-11-04', '2026-11-12', '2026-11-20']);
  for (const k of monthDays('2026-11')) {
    if (dowOfKey(k) === 0 || absent.has(k)) continue;
    byDate[k] = att(k);
  }
  const s = monthSummary(emp(), '2026-11', byDate, daily, now);
  // 22 days worked at 400 a day. The five Sundays and the three absences bring nothing.
  assert.equal(s.mode, 'day');
  assert.equal(s.paidDays, 22);
  assert.equal(s.net, 8800);
  // Nothing is "cut", because nothing beyond the days worked was ever owed.
  assert.equal(s.deduction, 0);
  assert.equal(s.leaveFree, 0);
  // The same month paid by the month is worth more: the Sundays and two free leaves are paid.
  assert.equal(monthSummary(emp(), '2026-11', byDate, { ...settings, paidLeavePerMonth: 2 }, now).net, 11600);
});

test('daily wage: a half day is half the money, paid leave is a full day', () => {
  const now = keyToMs('2026-12-05', 10, 0);
  const daily: Settings = { ...settings, payMode: 'day', weeklyOff: [] };
  const byDate: Record<string, Attendance> = {};
  for (const k of monthDays('2026-11')) byDate[k] = att(k);
  byDate['2026-11-10'] = att('2026-11-10', { adminStatus: 'half' });
  byDate['2026-11-11'] = att('2026-11-11', { adminStatus: 'leave' });
  byDate['2026-11-12'] = att('2026-11-12', { adminStatus: 'absent' });
  const s = monthSummary(emp(), '2026-11', byDate, daily, now);
  assert.equal(s.paidDays, 28.5);
  assert.equal(s.net, 11400);
});

// ---------- language ----------

test('canteens: names from an older database are made four long, and the old second name is replaced', () => {
  assert.deepEqual(readSiteNames(['Cafeteria', 'Urban Bistro']), ['Cafeteria', 'Sport Complex', 'Delhi', 'Sonipat']);
  assert.deepEqual(readSiteNames(undefined), ['Cafeteria', 'Sport Complex', 'Delhi', 'Sonipat']);
  // Names the admin chose are kept, wherever they are.
  assert.deepEqual(readSiteNames(['Main', ' Hostel ', '', 'Sonipat 2']), ['Main', 'Hostel', 'Delhi', 'Sonipat 2']);
  assert.deepEqual(readSiteNames(['Urban Bistro', 'Bistro'])[0], 'Urban Bistro');
});

test('timeline: the day in order, and leaving for the day is not a return', () => {
  const d = '2026-12-08';
  assert.deepEqual(dayTimeline(null), []);
  assert.deepEqual(dayTimeline(att(d, { inAt: null, outAt: null })), []);
  const day = att(d, {
    outs: [
      { l: keyToMs(d, 11, 0), r: keyToMs(d, 11, 25) },
      { l: keyToMs(d, 17, 50), r: keyToMs(d, 18, 0) },
    ],
  });
  assert.deepEqual(
    dayTimeline(day).map((e) => e.kind),
    ['in', 'exit', 'return', 'exit', 'out']
  );
  const back = dayTimeline(day)[2];
  assert.equal(back.kind === 'return' ? back.durMin : -1, 25);
  // Still outside and still on duty: the exit shows, with nothing after it.
  const open = att(d, { outAt: null, outs: [{ l: keyToMs(d, 12, 0), r: null }] });
  assert.deepEqual(
    dayTimeline(open).map((e) => e.kind),
    ['in', 'exit']
  );
});

test('map: only people on duty with a known place get a dot, coloured by where they are', () => {
  const d = '2026-12-08';
  const now = keyToMs(d, 12, 0);
  const seen = keyToMs(d, 11, 58);
  const spot = { lastLat: 28.61, lastLng: 77.2, lastSeenAt: seen };
  const people = [
    emp({ id: 'in', name: 'Asha' }),
    emp({ id: 'out', name: 'Bablu' }),
    emp({ id: 'quiet', name: 'Chand' }),
    emp({ id: 'old-app', name: 'Deepa' }),
    emp({ id: 'gone', name: 'Esha' }),
    emp({ id: 'absent', name: 'Farid' }),
  ];
  const rows = buildDayRows(
    people,
    {
      in: att(d, { empId: 'in', outAt: null, ...spot }),
      out: att(d, { empId: 'out', outAt: null, ...spot, outsideNow: true, outs: [{ l: keyToMs(d, 11, 40), r: null }] }),
      // Heard from last at 11:00: an hour of silence.
      quiet: att(d, { empId: 'quiet', outAt: null, ...spot, lastSeenAt: keyToMs(d, 11, 0) }),
      'old-app': att(d, { empId: 'old-app', outAt: null, lastSeenAt: seen }),
      // Punched out: no dot, even though the phone's last place is on record.
      gone: att(d, { empId: 'gone', outAt: keyToMs(d, 11, 30), ...spot }),
    },
    d,
    cafeRule,
    now
  );
  const pins = mapPins(rows);
  assert.deepEqual(
    pins.map((p) => [p.name, p.state]),
    [
      ['Asha', 'in'],
      ['Bablu', 'out'],
      ['Chand', 'lost'],
    ]
  );
  assert.deepEqual([pins[0].lat, pins[0].lng, pins[0].at], [28.61, 77.2, seen]);
  assert.deepEqual(
    unplaced(rows).map((r) => r.emp.name),
    ['Deepa']
  );
});

test('tasks: open ones first with the oldest on top, and what counts as left over', () => {
  const task = (id: string, over: Partial<Task>): Task => ({
    id,
    empId: 'e1',
    name: 'Rahul',
    site: 1,
    text: 'Freezer saaf karna',
    due: '2026-12-08',
    done: false,
    doneAt: null,
    createdAt: null,
    ...over,
  });
  const list = [
    task('done-old', { done: true, doneAt: 100 }),
    task('today', {}),
    task('done-new', { done: true, doneAt: 200 }),
    task('yesterday', { due: '2026-12-07' }),
  ];
  assert.deepEqual(
    sortTasks(list).map((x) => x.id),
    ['yesterday', 'today', 'done-new', 'done-old']
  );
  assert.equal(isOverdue(list[3], '2026-12-08'), true);
  assert.equal(isOverdue(list[1], '2026-12-08'), false);
  assert.equal(isOverdue(task('x', { due: '2026-12-01', done: true }), '2026-12-08'), false);
});

/** Every sentence handed to t(), tk() or tIn() anywhere in the app's code. */
function sentencesInCode(): Map<string, string> {
  const found = new Map<string, string>();
  const files: string[] = ['App.tsx'];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && e.name !== 'hi.ts') files.push(p);
    }
  };
  walk('src');
  const call = /(?<![\w.])(?:t|tk|tIn)\(\s*(?:[\w.?]+\s*,\s*)?(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g;
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(call)) {
      const text = m[2].replace(/\\n/g, '\n').replace(/\\(['"`\\])/g, '$1');
      found.set(text, file);
    }
  }
  return found;
}

test('language: every sentence in the app has Hindi wording with the same blanks', () => {
  const found = sentencesInCode();
  assert.ok(found.size > 150, `found only ${found.size} sentences: the scan is broken`);
  const blanks = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const missing: string[] = [];
  const wrong: string[] = [];
  for (const [text, file] of found) {
    if (text.includes('${')) wrong.push(`${file}: a sentence must not be built with \${}: ${text}`);
    const hi = HI[text];
    if (hi == null || hi.trim() === '') missing.push(`${file}: ${JSON.stringify(text)}`);
    else if (blanks(hi) !== blanks(text)) wrong.push(`blanks differ: ${JSON.stringify(text)} → ${JSON.stringify(hi)}`);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(missing, [], `${missing.length} sentences have no Hindi wording`);
  const unused = Object.keys(HI).filter((k) => !found.has(k));
  assert.deepEqual(unused, [], 'Hindi entries that no code uses');
});

test('language: Hindi wording, dates and durations', () => {
  assert.equal(tIn('hi', '{name} aa gaye', { name: 'Rahul' }), 'Rahul आ गए');
  assert.equal(tIn('hinglish', '{name} aa gaye', { name: 'Rahul' }), 'Rahul aa gaye');
  assert.equal(fmtDur(95, 'hi'), '1 घं 35 मि');
  assert.equal(fmtDur(20, 'hi'), '20 मिनट');
  assert.equal(fmtDur(60, 'hi'), '1 घंटा');
  assert.equal(fmtDate('2026-12-07', 'hi'), '07 दिसंबर 2026, सोम');
  assert.equal(fmtMonth('2026-11', 'hi'), 'नवंबर 2026');
  setLang('hi');
  try {
    assert.equal(t('Present'), 'हाज़िर');
    assert.equal(fmtDur(120), '2 घंटे');
    const rows = buildDayRows([emp({ name: 'Amit' })], {}, '2026-12-08', cafeRule, keyToMs('2026-12-08', 22, 0));
    assert.match(dailyReportText('2026-12-08', rows, 'Meri Duty'), /Amit: अभी नहीं आए/);
  } finally {
    setLang('hinglish');
  }
  assert.equal(t('Present'), 'Present');
});
