import type { Lang } from './i18n.ts';
import type { DateKey, MonthKey } from './time.ts';

export type Zone = {
  lat: number;
  lng: number;
  /** metres */
  radius: number;
};

/**
 * Which canteen: 1 is `zone`, 2 is `zone2`, and so on. The organisation runs four
 * canteens with the same rules; every employee works in one of them.
 */
export type SiteNo = 1 | 2 | 3 | 4;

export const SITES: SiteNo[] = [1, 2, 3, 4];

/** The settings field each canteen's location is kept in, in order. */
export const ZONE_KEYS = ['zone', 'zone2', 'zone3', 'zone4'] as const;

export type SiteNames = [string, string, string, string];

export type PayMode = 'month' | 'day';

/** One canteen's duty hours, 'HH:MM'. Empty means "use the cafe's". */
export type SiteShift = { start: string; end: string };
export type SiteShifts = [SiteShift, SiteShift, SiteShift, SiteShift];

export type Settings = {
  /** The organisation's name. */
  canteenName: string;
  /** Where the first canteen is. */
  zone: Zone | null;
  /** Where the second canteen is. */
  zone2: Zone | null;
  /** Where the third canteen is. */
  zone3: Zone | null;
  /** Where the fourth canteen is. */
  zone4: Zone | null;
  /** The four canteens' names, in order. */
  siteNames: SiteNames;
  /**
   * Each canteen's own duty hours, in order. A canteen that opens at seven judges its own people by
   * seven. Either time left empty falls back to the cafe-wide one below.
   */
  siteShifts: SiteShifts;
  /**
   * The versionCode of the newest app file, and where to download it. The admin publishes both
   * from Settings once they have installed it; a phone with an older app then offers the download.
   */
  newAppCode: number;
  newAppUrl: string;
  /** 'HH:MM', IST */
  shiftStart: string;
  /**
   * When duty is over, 'HH:MM' IST. A Punch Out before this counts as leaving early, and the staff
   * phone reminds them at this time if they are still punched in. '' turns both off.
   */
  shiftEnd: string;
  /**
   * How pay is worked out. 'month' is a monthly salary with cuts for leave beyond the allowance.
   * 'day' is a daily wage: only the days actually worked are paid, and nothing else is.
   */
  payMode: PayMode;
  /** Minutes after shiftStart before an arrival counts as late. */
  lateGraceMin: number;
  /** IN-to-OUT shorter than this many hours counts as a half day. 0 turns the rule off. */
  halfDayHours: number;
  /** Paid weekly off days, 0 = Sunday … 6 = Saturday. */
  weeklyOff: number[];
  /** When the daily report notification fires on the admin's phone, 'HH:MM' IST. */
  reportTime: string;
  /** Days of leave in a month that are not cut from pay. Leave beyond this is cut. */
  paidLeavePerMonth: number;
  /** Paid holidays (festival, cafe closed) on which nobody is counted absent. */
  holidays: DateKey[];
  /** 10-digit mobile number the daily report is sent to on WhatsApp. '' = choose the chat each time. */
  reportWhatsApp: string;
  /** Language of the admin's phone, so alerts written on staff phones arrive in it. */
  adminLang: Lang;
};

export const APP_NAME = 'Meri Duty';

export const DEFAULT_SETTINGS: Settings = {
  canteenName: APP_NAME,
  zone: null,
  zone2: null,
  zone3: null,
  zone4: null,
  siteNames: ['Cafeteria', 'Sport Complex', 'Delhi', 'Sonipat'],
  siteShifts: [
    { start: '', end: '' },
    { start: '', end: '' },
    { start: '', end: '' },
    { start: '', end: '' },
  ],
  newAppCode: 0,
  newAppUrl: '',
  shiftStart: '09:00',
  shiftEnd: '18:00',
  payMode: 'month',
  lateGraceMin: 15,
  halfDayHours: 4,
  weeklyOff: [],
  reportTime: '22:00',
  paidLeavePerMonth: 2,
  holidays: [],
  reportWhatsApp: '',
  adminLang: 'hinglish',
};

/**
 * The canteens' names as the database holds them, made four long. A database from before there were
 * four canteens has only the first two; and the second was called "Urban Bistro" until 1.2.0, so
 * where nobody has renamed it since, it follows its new name without the admin having to retype it.
 */
export function readSiteNames(raw: unknown): SiteNames {
  const names: unknown[] = Array.isArray(raw) ? raw : [];
  return DEFAULT_SETTINGS.siteNames.map((fallback, i) => {
    const saved = names[i];
    const name = typeof saved === 'string' ? saved.trim() : '';
    return !name || (i === 1 && name === 'Urban Bistro') ? fallback : name;
  }) as SiteNames;
}

/** The canteens' hours as the database holds them, made four long and cleaned of rubbish. */
export function readSiteShifts(raw: unknown): SiteShifts {
  const saved: unknown[] = Array.isArray(raw) ? raw : [];
  const one = (v: unknown): SiteShift => {
    const o = (v ?? {}) as { start?: unknown; end?: unknown };
    const text = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
    return { start: text(o.start), end: text(o.end) };
  };
  return [one(saved[0]), one(saved[1]), one(saved[2]), one(saved[3])];
}

export type ZoneFields = Pick<Settings, 'zone' | 'zone2' | 'zone3' | 'zone4'>;

/** Where one canteen is, or null while the admin has not set it yet. */
export function zoneOf(s: ZoneFields, site: SiteNo): Zone | null {
  return s[ZONE_KEYS[site - 1]];
}

/** Every canteen whose location is set, with its number. Staff may punch at any of them. */
export function cafeZones(s: ZoneFields): { site: SiteNo; zone: Zone }[] {
  const out: { site: SiteNo; zone: Zone }[] = [];
  for (const site of SITES) {
    const zone = zoneOf(s, site);
    if (zone) out.push({ site, zone });
  }
  return out;
}

export type EmployeeStatus = 'pending' | 'approved' | 'rejected' | 'disabled';

export type Employee = {
  id: string;
  name: string;
  phone: string;
  job: string;
  /** Monthly salary in rupees. */
  salary: number;
  joinDate: DateKey;
  status: EmployeeStatus;
  /** Where the admin sends the salary. Any of these may be empty (paid in cash). */
  bankName: string;
  accountNumber: string;
  ifsc: string;
  /** The employee's own UPI address ('name@bank'), taken from their payment QR. '' if not given. */
  upiId: string;
  /** The name written in that QR, if it had one. */
  upiName: string;
  /** Sign-in id of the one phone this employee is tied to. '' for staff the admin added without a phone. */
  deviceUid: string;
  deviceName: string;
  createdAt: number | null;
  /** The canteen this person works in. null for staff who joined before there were two canteens. */
  site: SiteNo | null;
};

/** 'SBIN0001234': four letters, a zero, then six letters or digits. */
export function isValidIfsc(text: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(text.trim().toUpperCase());
}

/** Indian bank account numbers are 9 to 18 digits. */
export function isValidAccountNumber(text: string): boolean {
  return /^\d{9,18}$/.test(text.trim());
}

/** '123456789012' → 'XXXXXXXX9012', for showing on screen without exposing the whole number. */
export function maskAccount(text: string): string {
  const t = text.trim();
  if (t.length <= 4) return t;
  return 'X'.repeat(t.length - 4) + t.slice(-4);
}

/** '98765 43210', '+91 9876543210', '09876543210' → '9876543210'. Null if it is not an Indian mobile number. */
export function cleanMobile(text: string): string | null {
  let d = text.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** One stretch spent outside the zone while on duty. Times are epoch ms; `r` is null while still out. */
export type OutInterval = { l: number; r: number | null };

export type AdminDayStatus = 'present' | 'half' | 'absent' | 'leave';

/** One employee's record for one day. */
export type Attendance = {
  empId: string;
  name: string;
  date: DateKey;
  inAt: number | null;
  outAt: number | null;
  inDist: number | null;
  outDist: number | null;
  /** The canteen where IN was punched. null on records from before there were two canteens. */
  site: SiteNo | null;
  outs: OutInterval[];
  outsideNow: boolean;
  /** Last time the phone reported in while on duty. */
  lastSeenAt: number | null;
  /** Where the phone was at that moment. null on records from versions before 1.2.0. */
  lastLat: number | null;
  lastLng: number | null;
  /** Minutes on duty during which the phone sent nothing (GPS off, app closed, no internet). */
  gapMin: number;
  /** True if a fake-GPS app was detected during the day. */
  mock: boolean;
  /** Set when the admin overrides what the punches say. */
  adminStatus: AdminDayStatus | null;
  note: string;
};

/** Money given to an employee before the month's salary is settled. */
export type Advance = { id: string; date: DateKey; amount: number; note: string };

export type PayVia = 'upi' | 'bank' | 'cash';

/** The admin's note that a month's salary has been handed over. The app itself never moves money. */
export type PaidMark = { at: number; amount: number; via: PayVia };

/** One employee's money record for one month. */
export type Payroll = {
  empId: string;
  month: MonthKey;
  advances: Advance[];
  paid: PaidMark | null;
};
