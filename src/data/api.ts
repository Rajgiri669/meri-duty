import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { auth, db } from '../firebase';
import { earlyId, MAX_REASON } from '../lib/early';
import type { EarlyOut, EarlyStatus } from '../lib/early';
import { isLang, t } from '../lib/i18n';
import { leaveDates } from '../lib/leave';
import type { LeaveRequest, LeaveStatus } from '../lib/leave';
import { payrollId } from '../lib/payroll';
import { sortTasks } from '../lib/task';
import type { Task } from '../lib/task';
import { dateKey, isValidDateKey, monthDays } from '../lib/time';
import type { DateKey, MonthKey } from '../lib/time';
import type { TrackState } from '../lib/tracker';
import { DEFAULT_SETTINGS, readSiteNames, readSiteShifts, SITES, ZONE_KEYS } from '../lib/types';
import type {
  AdminDayStatus,
  Advance,
  Attendance,
  Employee,
  EmployeeStatus,
  OutInterval,
  PaidMark,
  Payroll,
  PayVia,
  Settings,
  SiteNo,
  Zone,
} from '../lib/types';

export type Unsub = () => void;
type OnError = (e: Error) => void;

// ---------- converting database documents ----------

function ms(v: any): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  return null;
}

function toEmployee(id: string, d: any): Employee {
  return {
    id,
    name: String(d.name ?? ''),
    phone: String(d.phone ?? ''),
    job: String(d.job ?? ''),
    salary: Number(d.salary ?? 0),
    joinDate: String(d.joinDate ?? '2000-01-01'),
    status: (d.status ?? 'pending') as EmployeeStatus,
    bankName: String(d.bankName ?? ''),
    accountNumber: String(d.accountNumber ?? ''),
    ifsc: String(d.ifsc ?? ''),
    upiId: String(d.upiId ?? ''),
    upiName: String(d.upiName ?? ''),
    deviceUid: String(d.deviceUid ?? ''),
    deviceName: String(d.deviceName ?? ''),
    createdAt: ms(d.createdAt),
    site: toSite(d.site),
  };
}

function toAttendance(d: any): Attendance {
  const outs: OutInterval[] = Array.isArray(d.outs)
    ? d.outs
        .filter((o: any) => o && typeof o.l === 'number')
        .map((o: any) => ({ l: o.l, r: typeof o.r === 'number' ? o.r : null }))
    : [];
  return {
    empId: String(d.empId ?? ''),
    name: String(d.name ?? ''),
    date: String(d.date ?? ''),
    inAt: ms(d.inAt),
    outAt: ms(d.outAt),
    inDist: typeof d.inDist === 'number' ? d.inDist : null,
    outDist: typeof d.outDist === 'number' ? d.outDist : null,
    site: toSite(d.site),
    outs,
    outsideNow: !!d.outsideNow,
    lastSeenAt: ms(d.lastSeenAt),
    lastLat: typeof d.lastLat === 'number' ? d.lastLat : null,
    lastLng: typeof d.lastLng === 'number' ? d.lastLng : null,
    gapMin: Number(d.gapMin ?? 0),
    mock: !!d.mock,
    adminStatus: (d.adminStatus ?? null) as AdminDayStatus | null,
    note: String(d.note ?? ''),
  };
}

function toZone(z: any): Zone | null {
  return z && typeof z.lat === 'number' && typeof z.lng === 'number' && typeof z.radius === 'number'
    ? { lat: z.lat, lng: z.lng, radius: z.radius }
    : null;
}

function toSite(v: any): SiteNo | null {
  return SITES.includes(v) ? (v as SiteNo) : null;
}

function toSettings(d: any): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, ...(d ?? {}) };
  for (const key of ZONE_KEYS) s[key] = toZone(d?.[key]);
  // A database written before there were four canteens has only the first names; the rest start at
  // their defaults, which the admin can rename in Settings.
  s.siteNames = readSiteNames(d?.siteNames);
  s.siteShifts = readSiteShifts(d?.siteShifts);
  if (!Array.isArray(s.weeklyOff)) s.weeklyOff = DEFAULT_SETTINGS.weeklyOff;
  // The app used to be called "Cafeteria"; a name nobody changed follows the app's new name.
  if (typeof s.canteenName !== 'string' || !s.canteenName.trim() || s.canteenName === 'Cafeteria') {
    s.canteenName = DEFAULT_SETTINGS.canteenName;
  }
  const leave = Number(s.paidLeavePerMonth);
  s.paidLeavePerMonth = Number.isFinite(leave) && leave >= 0 ? leave : DEFAULT_SETTINGS.paidLeavePerMonth;
  s.holidays = Array.isArray(s.holidays)
    ? s.holidays.filter((k: unknown): k is string => typeof k === 'string' && isValidDateKey(k)).sort()
    : [];
  s.reportWhatsApp = /^\d{10}$/.test(String(s.reportWhatsApp ?? '')) ? String(s.reportWhatsApp) : '';
  s.adminLang = isLang(s.adminLang) ? s.adminLang : DEFAULT_SETTINGS.adminLang;
  s.payMode = s.payMode === 'day' ? 'day' : 'month';
  const code = Number(s.newAppCode);
  s.newAppCode = Number.isInteger(code) && code > 0 ? code : 0;
  s.newAppUrl = typeof s.newAppUrl === 'string' ? s.newAppUrl : '';
  return s;
}

function toPayroll(d: any): Payroll {
  const advances: Advance[] = Array.isArray(d?.advances)
    ? d.advances
        .filter((a: any) => a && typeof a.amount === 'number' && a.amount > 0)
        .map((a: any) => ({
          id: String(a.id ?? ''),
          date: String(a.date ?? ''),
          amount: a.amount,
          note: String(a.note ?? ''),
        }))
    : [];
  const paidAt = ms(d?.paid?.at);
  const paid: PaidMark | null =
    d?.paid && paidAt != null
      ? { at: paidAt, amount: Number(d.paid.amount ?? 0), via: (d.paid.via ?? 'cash') as PayVia }
      : null;
  return { empId: String(d?.empId ?? ''), month: String(d?.month ?? ''), advances, paid };
}

function attId(empId: string, date: DateKey): string {
  return `${empId}_${date}`;
}

/** Rejects if `p` has not settled in time. A database write made with no internet never settles on its own. */
export function withTimeout<T>(p: Promise<T>, millis = 15000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TIMEOUT')), millis);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

/** Turns a database or sign-in error into a sentence the person can act on. */
export function errorText(e: any): string {
  const code = String(e?.code ?? e?.message ?? '');
  if (code.includes('TIMEOUT') || code.includes('network-request-failed') || code.includes('unavailable')) {
    return t('Internet nahi chal raha. Net check karke dobara try karein.');
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return t('Email ya password galat hai.');
  }
  if (code.includes('email-already-in-use')) return t('Is email se account pehle se bana hai. Login karein.');
  if (code.includes('weak-password')) return t('Password kam se kam 6 letter ka rakhein.');
  if (code.includes('invalid-email')) return t('Email sahi nahi hai.');
  if (code.includes('too-many-requests')) return t('Bahut baar galat password daala gaya. Thodi der baad try karein.');
  if (code.includes('ADMIN_EXISTS')) return t('Admin account pehle se bana hua hai. Usi email se login karein.');
  if (code.includes('ALREADY_IN')) return t('Aaj ka Punch In pehle hi ho chuka hai.');
  if (code.includes('ALREADY_OUT')) return t('Aaj ka Punch Out pehle hi ho chuka hai.');
  if (code.includes('NOT_IN')) return t('Pehle Punch In karein.');
  if (code.includes('permission-denied')) {
    return t('Permission nahi mili. Phone ki date aur time sahi hai ya nahi, check karein. Phir bhi na ho to app ka naya version dalein.');
  }
  return t('Kuch gadbad ho gayi. Dobara try karein.');
}

// ---------- sign-in ----------

export function watchAuth(cb: (user: User | null) => void): Unsub {
  return onAuthStateChanged(auth(), cb);
}

let claimingAdmin = false;
/** True while a brand-new admin account is being set up (the admin record is not written yet). */
export function isClaimingAdmin(): boolean {
  return claimingAdmin;
}

export async function adminLogin(email: string, password: string): Promise<void> {
  await withTimeout(signInWithEmailAndPassword(auth(), email.trim(), password));
}

/**
 * A staff member's own account. The same email and password work on any phone and after a logout,
 * so nobody has to fill the form again: the account is the person, not the phone.
 */
export async function employeeSignUp(email: string, password: string): Promise<void> {
  await withTimeout(createUserWithEmailAndPassword(auth(), email.trim(), password));
}

export async function employeeLogin(email: string, password: string): Promise<void> {
  await withTimeout(signInWithEmailAndPassword(auth(), email.trim(), password));
}

/** First-time setup. Works only while no admin exists; the database refuses a second admin. */
export async function adminCreate(email: string, password: string): Promise<void> {
  claimingAdmin = true;
  try {
    const cred = await withTimeout(createUserWithEmailAndPassword(auth(), email.trim(), password));
    try {
      await withTimeout(
        setDoc(doc(db(), 'meta', 'admin'), {
          uid: cred.user.uid,
          email: email.trim(),
          createdAt: serverTimestamp(),
        })
      );
    } catch (e: any) {
      if (String(e?.code ?? '').includes('permission-denied')) {
        await deleteUser(cred.user).catch(() => {});
        throw new Error('ADMIN_EXISTS');
      }
      throw e;
    }
    await setDoc(doc(db(), 'meta', 'settings'), DEFAULT_SETTINGS, { merge: true }).catch(() => {});
  } finally {
    claimingAdmin = false;
  }
}

/** "Password bhool gaye?": Firebase emails a link for choosing a new password. */
export async function sendAdminPasswordReset(email: string): Promise<void> {
  await withTimeout(sendPasswordResetEmail(auth(), email.trim()));
}

/** "Password bhool gaye?" on any login screen: Firebase emails a link to set a new one. */
export async function sendPasswordReset(email: string): Promise<void> {
  await withTimeout(sendPasswordResetEmail(auth(), email.trim()));
}

/**
 * The signed-in admin changes their own login. The current password is asked again first.
 * A new email only takes effect once the link Firebase sends to it is opened; the admin record
 * is tied to the account, not the email, so the admin stays admin.
 */
export async function changeAdminLogin(
  currentPassword: string,
  next: { email?: string; password?: string }
): Promise<{ emailSent: boolean; passwordChanged: boolean }> {
  const user = auth().currentUser;
  if (!user || !user.email) throw new Error('NOT_SIGNED_IN');
  await withTimeout(reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword)));
  const newEmail = next.email?.trim() ?? '';
  const emailSent = !!newEmail && newEmail.toLowerCase() !== user.email.toLowerCase();
  // The email step changes nothing until its link is opened, so it goes first: if it fails, nothing has changed.
  if (emailSent) await withTimeout(verifyBeforeUpdateEmail(user, newEmail));
  const passwordChanged = !!next.password;
  if (next.password) await withTimeout(updatePassword(user, next.password));
  return { emailSent, passwordChanged };
}

export async function logout(): Promise<void> {
  await signOut(auth());
}

export function watchAdminRecord(
  cb: (rec: { uid: string; email: string } | null) => void,
  onError?: OnError
): Unsub {
  return onSnapshot(
    doc(db(), 'meta', 'admin'),
    { includeMetadataChanges: true },
    (snap) => {
      // Wait until the server has accepted the record. A new admin's own not-yet-saved write shows
      // up here first, and opening the admin screens on it would get their first reads refused.
      if (snap.metadata.hasPendingWrites) return;
      const d = snap.data();
      cb(snap.exists() && d ? { uid: String(d.uid), email: String(d.email ?? '') } : null);
    },
    (e) => onError?.(e)
  );
}

// ---------- settings ----------

export function watchSettings(cb: (s: Settings) => void, onError?: OnError): Unsub {
  return onSnapshot(
    doc(db(), 'meta', 'settings'),
    (snap) => cb(toSettings(snap.data())),
    (e) => onError?.(e)
  );
}

export async function getSettings(): Promise<Settings> {
  const snap = await getDoc(doc(db(), 'meta', 'settings'));
  return toSettings(snap.data());
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await withTimeout(setDoc(doc(db(), 'meta', 'settings'), patch, { merge: true }));
}

// ---------- employees ----------

export type Application = {
  name: string;
  phone: string;
  job: string;
  salary: number;
  joinDate: DateKey;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  upiId?: string;
  upiName?: string;
  deviceName: string;
  /** The canteen the person works in. */
  site: SiteNo;
};

/**
 * UPI details go into an application only when there are some, so that an application without
 * them is still accepted by a database whose rules have not been updated yet.
 */
function withUpi<T extends { upiId?: string; upiName?: string }>(app: T): T {
  const out = { ...app };
  if (!out.upiId) {
    delete out.upiId;
    delete out.upiName;
  } else {
    out.upiName = out.upiName ?? '';
  }
  return out;
}

/** Signs this phone in (silently, no password) and sends the employee's details for the admin to approve. */
export async function applyAsEmployee(app: Application): Promise<void> {
  const a = auth();
  await a.authStateReady();
  let user = a.currentUser;
  // Normally the staff member has just made their own account. Phones from older versions of the
  // app have no account at all, and are signed in quietly as before.
  if (!user) user = (await withTimeout(signInAnonymously(a))).user;
  await withTimeout(
    addDoc(collection(db(), 'employees'), {
      ...withUpi(app),
      status: 'pending',
      deviceUid: user.uid,
      createdAt: serverTimestamp(),
    })
  );
}

/** Re-sends a rejected (or still pending) application with corrected details. */
export async function reapply(emp: Employee, app: Application): Promise<void> {
  await withTimeout(
updateDoc(doc(db(), 'employees', emp.id), {
      ...(emp.upiId ? { ...app, upiId: app.upiId ?? '', upiName: app.upiName ?? '' } : withUpi(app)),
      status: 'pending',
      deviceUid: emp.deviceUid,
    })
  );
}

const STATUS_RANK: Record<EmployeeStatus, number> = { approved: 0, pending: 1, disabled: 2, rejected: 3 };

/** The employee record tied to this phone, or null if it has none. */
export function watchMyEmployee(
  uid: string,
  cb: (emp: Employee | null) => void,
  onError?: OnError
): Unsub {
  const q = query(collection(db(), 'employees'), where('deviceUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => toEmployee(d.id, d.data()));
      list.sort(
        (x, y) => STATUS_RANK[x.status] - STATUS_RANK[y.status] || (y.createdAt ?? 0) - (x.createdAt ?? 0)
      );
      cb(list[0] ?? null);
    },
    (e) => onError?.(e)
  );
}

export function watchEmployees(cb: (list: Employee[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    collection(db(), 'employees'),
    (snap) => {
      const list = snap.docs.map((d) => toEmployee(d.id, d.data()));
      list.sort((a, b) => a.name.localeCompare(b.name));
      cb(list);
    },
    (e) => onError?.(e)
  );
}

/** What the admin can set about an employee. */
export type EmployeeDetails = Pick<
  Employee,
  'name' | 'phone' | 'job' | 'salary' | 'joinDate' | 'bankName' | 'accountNumber' | 'ifsc'
> & { upiId?: string; upiName?: string; site?: SiteNo };

export async function updateEmployee(
  id: string,
  patch: Partial<EmployeeDetails & Pick<Employee, 'status'>>
): Promise<void> {
  await withTimeout(updateDoc(doc(db(), 'employees', id), patch));
}

export async function approveEmployee(id: string, details: EmployeeDetails): Promise<void> {
  await withTimeout(
    updateDoc(doc(db(), 'employees', id), { ...details, status: 'approved', approvedAt: serverTimestamp() })
  );
}

/**
 * Admin adds someone who has no phone of their own (or no smartphone). Their attendance is then
 * marked by the admin by hand. If they later get a phone and apply with the same mobile number,
 * "ye inka naya phone hai" moves this record onto it.
 */
export async function adminAddEmployee(details: EmployeeDetails): Promise<void> {
  await withTimeout(
    addDoc(collection(db(), 'employees'), {
      upiId: '',
      upiName: '',
      ...details,
      status: 'approved',
      deviceUid: '',
      deviceName: '',
      createdAt: serverTimestamp(),
      approvedAt: serverTimestamp(),
    })
  );
}

/** An approved employee saves (or removes, with '') their own UPI address from their own phone. */
export async function setMyUpi(empId: string, upiId: string, upiName: string): Promise<void> {
  await withTimeout(
    updateDoc(doc(db(), 'employees', empId), { upiId, upiName, upiUpdatedAt: serverTimestamp() })
  );
}

export async function deleteEmployee(id: string): Promise<void> {
  await withTimeout(deleteDoc(doc(db(), 'employees', id)));
}

/**
 * The employee got a new phone (or reinstalled the app) and applied again. This moves their existing
 * record, with all its history, onto the new phone and drops the duplicate application.
 */
export async function moveToNewPhone(existing: Employee, application: Employee): Promise<void> {
  const batch = writeBatch(db());
  batch.update(doc(db(), 'employees', existing.id), {
    deviceUid: application.deviceUid,
    deviceName: application.deviceName,
    status: 'approved',
  });
  batch.delete(doc(db(), 'employees', application.id));
  await withTimeout(batch.commit());
}

// ---------- attendance ----------

export function watchDay(
  date: DateKey,
  cb: (byEmp: Record<string, Attendance>) => void,
  onError?: OnError
): Unsub {
  const q = query(collection(db(), 'attendance'), where('date', '==', date));
  return onSnapshot(
    q,
    (snap) => {
      const out: Record<string, Attendance> = {};
      snap.docs.forEach((d) => {
        const a = toAttendance(d.data({ serverTimestamps: 'estimate' }));
        out[a.empId] = a;
      });
      cb(out);
    },
    (e) => onError?.(e)
  );
}

export function watchMyDay(
  empId: string,
  date: DateKey,
  cb: (att: Attendance | null) => void,
  onError?: OnError
): Unsub {
  return onSnapshot(
    doc(db(), 'attendance', attId(empId, date)),
    (snap) => cb(snap.exists() ? toAttendance(snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e)
  );
}

/** Everyone's records for a month: employee id → date → record. Admin only. */
export async function getMonth(month: MonthKey): Promise<Record<string, Record<DateKey, Attendance>>> {
  const q = query(
    collection(db(), 'attendance'),
    where('date', '>=', `${month}-01`),
    where('date', '<=', `${month}-31`)
  );
  const snap = await withTimeout(getDocs(q), 20000);
  const out: Record<string, Record<DateKey, Attendance>> = {};
  snap.docs.forEach((d) => {
    const a = toAttendance(d.data());
    (out[a.empId] ??= {})[a.date] = a;
  });
  return out;
}

/** One employee's own records for a month, up to today. */
export async function getMyMonth(
  empId: string,
  month: MonthKey,
  nowMs: number
): Promise<Record<DateKey, Attendance>> {
  const today = dateKey(nowMs);
  const keys = monthDays(month).filter((k) => k <= today);
  const snaps = await withTimeout(
    Promise.all(keys.map((k) => getDoc(doc(db(), 'attendance', attId(empId, k))))),
    20000
  );
  const out: Record<DateKey, Attendance> = {};
  snaps.forEach((s) => {
    if (s.exists()) {
      const a = toAttendance(s.data());
      out[a.date] = a;
    }
  });
  return out;
}

/** Punch IN. The time is stamped by the server, so changing the phone's clock does not help. */
export async function punchIn(
  emp: Employee,
  date: DateKey,
  dist: number,
  nowMs: number,
  site: SiteNo,
  /** Where the phone was at the punch, for the admin's map. */
  spot?: { lat: number; lng: number }
): Promise<void> {
  const ref = doc(db(), 'attendance', attId(emp.id, date));
  const place = spot ? { lastLat: spot.lat, lastLng: spot.lng } : {};
  const snap = await withTimeout(getDoc(ref));
  if (snap.exists()) {
    if (snap.data().inAt != null) throw new Error('ALREADY_IN');
    await withTimeout(updateDoc(ref, { inAt: serverTimestamp(), inDist: dist, site, lastSeenAt: nowMs, ...place }));
    return;
  }
  await withTimeout(
    setDoc(ref, {
      empId: emp.id,
      name: emp.name,
      date,
      inAt: serverTimestamp(),
      outAt: null,
      inDist: dist,
      outDist: null,
      site,
      outs: [],
      outsideNow: false,
      lastSeenAt: nowMs,
      gapMin: 0,
      mock: false,
      adminStatus: null,
      note: '',
      ...place,
    })
  );
}

/**
 * Punch OUT. `track` is what the phone's tracker knows at the end: the final list of outside
 * stretches (any open one closed) and the no-signal total. null when the phone was not tracking.
 */
export async function punchOut(
  emp: Employee,
  date: DateKey,
  dist: number,
  nowMs: number,
  track: { outs: OutInterval[]; gapMin: number } | null
): Promise<void> {
  const ref = doc(db(), 'attendance', attId(emp.id, date));
  const snap = await withTimeout(getDoc(ref));
  if (!snap.exists() || snap.data().inAt == null) throw new Error('NOT_IN');
  if (snap.data().outAt != null) throw new Error('ALREADY_OUT');
  const patch: Record<string, unknown> = {
    outAt: serverTimestamp(),
    outDist: dist,
    outsideNow: false,
    lastSeenAt: nowMs,
  };
  if (track) {
    patch.outs = track.outs;
    patch.gapMin = track.gapMin;
  }
  await withTimeout(updateDoc(ref, patch));
}

/** The phone's periodic report while on duty: outside stretches so far, and proof it is still alive. */
export async function syncTrack(empId: string, state: TrackState, nowMs: number): Promise<void> {
  const ref = doc(db(), 'attendance', attId(empId, state.date));
  const report = {
    outs: state.outs,
    outsideNow: state.outside,
    lastSeenAt: nowMs,
    gapMin: state.gapMin,
    mock: state.mock,
  };
  if (state.lastLat == null || state.lastLng == null) {
    await withTimeout(updateDoc(ref, report), 12000);
    return;
  }
  try {
    await withTimeout(updateDoc(ref, { ...report, lastLat: state.lastLat, lastLng: state.lastLng }), 12000);
  } catch (e) {
    // A database still on the rules from before 1.2.0 refuses the two new fields. The zone report
    // matters far more than the dot on the map, so it is sent again without them.
    if ((e as { code?: string })?.code !== 'permission-denied') throw e;
    await withTimeout(updateDoc(ref, report), 12000);
  }
}

export type DayEdit = {
  adminStatus: AdminDayStatus | null;
  inAt: number | null;
  outAt: number | null;
  note: string;
};

/** Admin correction of one employee's day (forgot to punch, paid leave, wrong time…). */
export async function adminSetDay(emp: Employee, date: DateKey, edit: DayEdit): Promise<void> {
  const ref = doc(db(), 'attendance', attId(emp.id, date));
  const snap = await withTimeout(getDoc(ref));
  const times = {
    inAt: edit.inAt == null ? null : Timestamp.fromMillis(edit.inAt),
    outAt: edit.outAt == null ? null : Timestamp.fromMillis(edit.outAt),
  };
  if (snap.exists()) {
    await withTimeout(
      updateDoc(ref, { ...times, adminStatus: edit.adminStatus, note: edit.note, editedAt: serverTimestamp() })
    );
    return;
  }
  await withTimeout(
    setDoc(ref, {
      ...blankDay(emp, date),
      ...times,
      adminStatus: edit.adminStatus,
      note: edit.note,
      editedAt: serverTimestamp(),
    })
  );
}

function blankDay(emp: Pick<Employee, 'id' | 'name'>, date: DateKey) {
  return {
    empId: emp.id,
    name: emp.name,
    date,
    inAt: null,
    outAt: null,
    inDist: null,
    outDist: null,
    outs: [],
    outsideNow: false,
    lastSeenAt: null,
    gapMin: 0,
    mock: false,
    note: '',
  };
}

export type DayMark = {
  emp: Employee;
  /** null = go back to what the punches say. */
  status: AdminDayStatus | null;
  /** Whether a record for that day is already there (from a punch or an earlier marking). */
  hasRecord: boolean;
};

/** Admin marks several people present / half day / absent / on leave for one day, in one go. */
export async function adminMarkDays(date: DateKey, marks: DayMark[]): Promise<void> {
  if (marks.length === 0) return;
  const batch = writeBatch(db());
  for (const m of marks) {
    const ref = doc(db(), 'attendance', attId(m.emp.id, date));
    if (m.hasRecord) {
      batch.update(ref, { adminStatus: m.status, editedAt: serverTimestamp() });
    } else if (m.status != null) {
      batch.set(ref, { ...blankDay(m.emp, date), adminStatus: m.status, editedAt: serverTimestamp() });
    }
  }
  await withTimeout(batch.commit());
}

// ---------- chhutti: the staff ask, the admin answers ----------

function toLeave(id: string, d: any): LeaveRequest {
  const status = ['pending', 'approved', 'rejected', 'cancelled'].includes(d?.status) ? d.status : 'pending';
  const from = String(d?.from ?? '');
  return {
    id,
    empId: String(d?.empId ?? ''),
    name: String(d?.name ?? ''),
    site: toSite(d?.site),
    from,
    to: String(d?.to ?? from),
    reason: String(d?.reason ?? ''),
    status: status as LeaveStatus,
    paid: d?.paid === true,
    createdAt: ms(d?.createdAt),
    decidedAt: ms(d?.decidedAt),
  };
}

/** This phone's own leave requests, newest first. */
export function watchMyLeaves(cb: (list: LeaveRequest[]) => void, onError?: OnError): Unsub {
  const uid = auth().currentUser?.uid ?? '';
  return onSnapshot(
    query(collection(db(), 'leaves'), where('deviceUid', '==', uid)),
    (snap) => cb(snap.docs.map((d) => toLeave(d.id, d.data())).sort((a, b) => b.from.localeCompare(a.from))),
    (e) => onError?.(e)
  );
}

/** Admin: the requests still waiting for an answer, soonest first. */
export function watchPendingLeaves(cb: (list: LeaveRequest[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    query(collection(db(), 'leaves'), where('status', '==', 'pending')),
    (snap) => cb(snap.docs.map((d) => toLeave(d.id, d.data())).sort((a, b) => a.from.localeCompare(b.from))),
    (e) => onError?.(e)
  );
}

/**
 * Every chhutti request from `since` onwards, newest first: the ones waiting and the ones answered.
 * Filtering on one field needs no index, so this works on a database nobody has tuned.
 */
export function watchLeavesSince(since: DateKey, cb: (list: LeaveRequest[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    query(collection(db(), 'leaves'), where('from', '>=', since)),
    (snap) => cb(snap.docs.map((d) => toLeave(d.id, d.data())).sort((x, y) => y.from.localeCompare(x.from))),
    (e) => onError?.(e)
  );
}

export async function askLeave(emp: Employee, from: DateKey, to: DateKey, reason: string): Promise<void> {
  await withTimeout(
    addDoc(collection(db(), 'leaves'), {
      empId: emp.id,
      name: emp.name,
      site: emp.site,
      deviceUid: emp.deviceUid,
      from,
      to,
      reason: reason.trim().slice(0, 200),
      status: 'pending',
      paid: false,
      createdAt: serverTimestamp(),
      decidedAt: null,
    })
  );
}

/** The staff member takes back a request the admin has not answered yet. */
export async function cancelLeave(id: string): Promise<void> {
  await withTimeout(updateDoc(doc(db(), 'leaves', id), { status: 'cancelled', decidedAt: serverTimestamp() }));
}

/**
 * The admin's answer. On yes, every day of the request is marked on the attendance sheet:
 * 'leave' when the pay is not to be cut, 'absent' when it comes out of the monthly allowance.
 * A day the staff member has already punched keeps its times; only the marking is put on top.
 */
export async function decideLeave(req: LeaveRequest, decision: { approve: boolean; paid: boolean }): Promise<void> {
  const leaveRef = doc(db(), 'leaves', req.id);
  if (!decision.approve) {
    await withTimeout(updateDoc(leaveRef, { status: 'rejected', paid: false, decidedAt: serverTimestamp() }));
    return;
  }
  const dates = leaveDates(req.from, req.to);
  const status: AdminDayStatus = decision.paid ? 'leave' : 'absent';
  const who = { id: req.empId, name: req.name };
  const refs = dates.map((d) => doc(db(), 'attendance', attId(req.empId, d)));
  const snaps = await withTimeout(Promise.all(refs.map((r) => getDoc(r))));
  const batch = writeBatch(db());
  refs.forEach((ref, i) => {
    if (snaps[i].exists()) batch.update(ref, { adminStatus: status, editedAt: serverTimestamp() });
    else batch.set(ref, { ...blankDay(who, dates[i]), adminStatus: status, editedAt: serverTimestamp() });
  });
  batch.update(leaveRef, { status: 'approved', paid: decision.paid, decidedAt: serverTimestamp() });
  await withTimeout(batch.commit());
}

// ---------- "mujhe aaj jaldi jaana hai" ----------

function toEarly(id: string, d: any): EarlyOut {
  return {
    id,
    empId: String(d?.empId ?? ''),
    name: String(d?.name ?? ''),
    site: toSite(d?.site),
    date: String(d?.date ?? '') as DateKey,
    reason: String(d?.reason ?? ''),
    status: (d?.status ?? 'pending') as EarlyStatus,
    createdAt: ms(d?.createdAt),
    decidedAt: ms(d?.decidedAt),
  };
}

/** This phone's own requests, newest day first. */
export function watchMyEarlyOuts(cb: (list: EarlyOut[]) => void, onError?: OnError): Unsub {
  const uid = auth().currentUser?.uid ?? '';
  return onSnapshot(
    query(collection(db(), 'earlyouts'), where('deviceUid', '==', uid)),
    (snap) => cb(snap.docs.map((d) => toEarly(d.id, d.data())).sort((a, b) => b.date.localeCompare(a.date))),
    (e) => onError?.(e)
  );
}

/** Admin: every "jaldi jaana hai" of one day. One field, so no database index is needed. */
export function watchEarlyOutsOn(date: DateKey, cb: (list: EarlyOut[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    query(collection(db(), 'earlyouts'), where('date', '==', date)),
    (snap) => cb(snap.docs.map((d) => toEarly(d.id, d.data())).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))),
    (e) => onError?.(e)
  );
}

/** Asks the admin for permission to go home early. Asking again after a no replaces the old reason. */
export async function askEarlyOut(emp: Employee, date: DateKey, reason: string): Promise<void> {
  const ref = doc(db(), 'earlyouts', earlyId(emp.id, date));
  const text = reason.trim().slice(0, MAX_REASON);
  // The first ask of the day writes the whole paper; asking again after a no only fills it in
  // afresh. The app does not look first: a paper that is not there yet is nobody's to read.
  try {
    await withTimeout(
      setDoc(ref, {
        empId: emp.id,
        name: emp.name,
        site: emp.site,
        deviceUid: emp.deviceUid,
        date,
        reason: text,
        status: 'pending',
        createdAt: serverTimestamp(),
        decidedAt: null,
      })
    );
  } catch (e) {
    if ((e as { code?: string })?.code !== 'permission-denied') throw e;
    await withTimeout(
      updateDoc(ref, { reason: text, status: 'pending', createdAt: serverTimestamp(), decidedAt: null })
    );
  }
}

/** The staff member takes back a request the admin has not answered yet. */
export async function cancelEarlyOut(id: string): Promise<void> {
  await withTimeout(updateDoc(doc(db(), 'earlyouts', id), { status: 'cancelled', decidedAt: serverTimestamp() }));
}

/** The admin's yes or no. */
export async function decideEarlyOut(id: string, approve: boolean): Promise<void> {
  await withTimeout(
    updateDoc(doc(db(), 'earlyouts', id), {
      status: approve ? 'approved' : 'rejected',
      decidedAt: serverTimestamp(),
    })
  );
}

// ---------- advance and salary payment (a record only; the app never moves money) ----------

/** Everyone's money record for a month: employee id → record. Admin only. */
export function watchPayrollMonth(
  month: MonthKey,
  cb: (byEmp: Record<string, Payroll>) => void,
  onError?: OnError
): Unsub {
  const q = query(collection(db(), 'payroll'), where('month', '==', month));
  return onSnapshot(
    q,
    (snap) => {
      const out: Record<string, Payroll> = {};
      snap.docs.forEach((d) => {
        const p = toPayroll(d.data({ serverTimestamps: 'estimate' }));
        if (p.empId) out[p.empId] = p;
      });
      cb(out);
    },
    (e) => onError?.(e)
  );
}

/** One employee's own money record for a month, or null if there is none. */
export async function getMyPayroll(empId: string, month: MonthKey): Promise<Payroll | null> {
  const snap = await withTimeout(getDoc(doc(db(), 'payroll', payrollId(empId, month))), 12000);
  return snap.exists() ? toPayroll(snap.data()) : null;
}

export async function addAdvance(empId: string, month: MonthKey, advance: Advance): Promise<void> {
  await withTimeout(
    setDoc(
      doc(db(), 'payroll', payrollId(empId, month)),
      { empId, month, advances: arrayUnion(advance) },
      { merge: true }
    )
  );
}

export async function removeAdvance(empId: string, month: MonthKey, advance: Advance): Promise<void> {
  await withTimeout(
    setDoc(
      doc(db(), 'payroll', payrollId(empId, month)),
      { empId, month, advances: arrayRemove(advance) },
      { merge: true }
    )
  );
}

/** Notes that the month's salary was handed over, or (with null) takes that note back. */
export async function setSalaryPaid(
  empId: string,
  month: MonthKey,
  paid: { amount: number; via: PayVia } | null
): Promise<void> {
  await withTimeout(
    setDoc(
      doc(db(), 'payroll', payrollId(empId, month)),
      { empId, month, paid: paid ? { ...paid, at: serverTimestamp() } : null },
      { merge: true }
    )
  );
}

// ---------- notification addresses ----------

export async function addAdminPushToken(token: string): Promise<void> {
  await withTimeout(setDoc(doc(db(), 'meta', 'push'), { tokens: arrayUnion(token) }, { merge: true }));
}

export async function getAdminPushTokens(): Promise<string[]> {
  const snap = await withTimeout(getDoc(doc(db(), 'meta', 'push')), 10000);
  const t = snap.data()?.tokens;
  return Array.isArray(t) ? t.filter((x) => typeof x === 'string') : [];
}

// ---------- selfies: the photo taken with each punch ----------

export type PunchKind = 'in' | 'out';
export type DaySelfies = { in: string | null; out: string | null };

function selfieId(empId: string, date: DateKey, kind: PunchKind): string {
  return `${empId}_${date}_${kind}`;
}

/**
 * Keeps the selfie taken with a punch. It is its own record, not part of the day's attendance, so
 * that lists of days stay light: a photo is only fetched when the admin opens that person's day.
 */
export async function saveSelfie(emp: Employee, date: DateKey, kind: PunchKind, img: string): Promise<void> {
  await withTimeout(
    setDoc(doc(db(), 'selfies', selfieId(emp.id, date, kind)), {
      empId: emp.id,
      deviceUid: emp.deviceUid,
      date,
      kind,
      img,
      at: serverTimestamp(),
    })
  );
}

/** Both selfies of one person's day; null where none was taken (or the database is an older one). */
export async function getSelfies(empId: string, date: DateKey): Promise<DaySelfies> {
  const one = async (kind: PunchKind): Promise<string | null> => {
    try {
      const snap = await withTimeout(getDoc(doc(db(), 'selfies', selfieId(empId, date, kind))));
      const img = snap.exists() ? snap.data().img : null;
      return typeof img === 'string' && img ? img : null;
    } catch {
      return null;
    }
  };
  const [a, b] = await Promise.all([one('in'), one('out')]);
  return { in: a, out: b };
}

// ---------- tasks: work the admin gives a staff member ----------

function toTask(id: string, d: any): Task {
  return {
    id,
    empId: String(d?.empId ?? ''),
    name: String(d?.name ?? ''),
    site: toSite(d?.site),
    text: String(d?.text ?? ''),
    due: String(d?.due ?? ''),
    done: d?.status === 'done',
    doneAt: ms(d?.doneAt),
    createdAt: ms(d?.createdAt),
  };
}

/** Admin: every task for `since` onwards, finished or not. */
export function watchTasksSince(since: DateKey, cb: (list: Task[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    query(collection(db(), 'tasks'), where('due', '>=', since)),
    (snap) => cb(sortTasks(snap.docs.map((d) => toTask(d.id, d.data())))),
    (e) => onError?.(e)
  );
}

/** Staff: the tasks given to this phone's owner. */
export function watchMyTasks(deviceUid: string, cb: (list: Task[]) => void, onError?: OnError): Unsub {
  return onSnapshot(
    query(collection(db(), 'tasks'), where('deviceUid', '==', deviceUid)),
    (snap) => cb(sortTasks(snap.docs.map((d) => toTask(d.id, d.data())))),
    (e) => onError?.(e)
  );
}

export async function addTask(emp: Employee, text: string, due: DateKey): Promise<void> {
  await withTimeout(
    addDoc(collection(db(), 'tasks'), {
      empId: emp.id,
      name: emp.name,
      site: emp.site,
      deviceUid: emp.deviceUid,
      text: text.trim().slice(0, 200),
      due,
      status: 'open',
      createdAt: serverTimestamp(),
      doneAt: null,
    })
  );
}

/** Staff tick their own task off; the admin can do the same for staff who have no phone. */
export async function finishTask(id: string): Promise<void> {
  await withTimeout(updateDoc(doc(db(), 'tasks', id), { status: 'done', doneAt: serverTimestamp() }));
}

export async function deleteTask(id: string): Promise<void> {
  await withTimeout(deleteDoc(doc(db(), 'tasks', id)));
}
