// Takes pictures of the app's screens, to look at a change in the design without building an APK.
//
// It drives the web build in the Chrome (or Edge) already on this computer, at a phone's size, and
// first writes a little sample staff and attendance into the LOCAL Firebase emulator. It cannot
// reach the real project: every address below is 127.0.0.1 and the emulator's own "owner" pass.
//
// Before running, in two other terminals:   npm run emulators      npx expo start --web
//
//   node scripts/screenshots.mjs <folder-for-pictures> [setup] [seed] [admin] [staff] [widths]
//
// With no part named, all run: setup (empties the emulator and makes the admin from
// tests/dev-fixtures.json and the four canteens' locations), seed (sample data), admin (the admin's
// screens), staff (a new staff member registers, is approved and punches IN), widths (the first
// screen at three widths).

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [OUT_ARG, ...PARTS] = process.argv.slice(2);
if (!OUT_ARG) {
  console.error('Folder for the pictures is missing:  node scripts/screenshots.mjs <folder> [seed] [admin] [staff] [widths]');
  process.exit(1);
}
const OUT = resolve(OUT_ARG);
const parts = PARTS.length ? PARTS : ['setup', 'seed', 'admin', 'staff', 'widths'];
const FIX = JSON.parse(readFileSync(join(HERE, '..', 'tests', 'dev-fixtures.json'), 'utf8'));
const BROWSER = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
const PROFILE = join(tmpdir(), 'chacafe-screenshots-profile');
const PORT = 9377;
const ADMIN_SITE = 'http://localhost:8081/';
// A different address for the same server, so that the staff member's sign-in is kept apart.
const STAFF_SITE = 'http://127.0.0.1:8081/';
const DB = 'http://127.0.0.1:8080/v1/projects/demo-cafeteria/databases/(default)/documents';
const NEW_STAFF = 'Aman Verma';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** What the app wrote to the browser's console as an error, each kind once. */
const pageErrors = new Set();
const log = (...a) => console.log(...a);

// ---------- dates, in India's time ----------

const IST = 330 * 60000;
/** 'YYYY-MM-DD' of the day `n` days before today. */
const keyAgo = (n) => new Date(Date.now() + IST - n * 86400000).toISOString().slice(0, 10);
const TODAY = keyAgo(0);
const at = (key, hhmm) => new Date(`${key}T${hhmm}:00+05:30`);
const dmy = (key) => key.split('-').reverse().join('-');

// ---------- the emulator's database, written directly ----------

const value = (v) =>
  v === null
    ? { nullValue: null }
    : v instanceof Date
      ? { timestampValue: v.toISOString() }
      : typeof v === 'boolean'
        ? { booleanValue: v }
        : typeof v === 'number'
          ? Number.isInteger(v)
            ? { integerValue: String(v) }
            : { doubleValue: v }
          : typeof v === 'string'
            ? { stringValue: v }
            : Array.isArray(v)
              ? { arrayValue: { values: v.map(value) } }
              : { mapValue: { fields: fields(v) } };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)]));
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/** Writes a record. With `only`, just those fields of a record that is already there. */
async function put(path, data, only) {
  const q = only ? '?' + only.map((m) => 'updateMask.fieldPaths=' + m).join('&') : '';
  const r = await fetch(`${DB}/${path}${q}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields: fields(data) }) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
}

/** Reads a record straight from the emulator, as plain values. */
async function get(path) {
  const r = await fetch(`${DB}/${path}`, { headers: OWNER });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const plain = (v) =>
    'stringValue' in v
      ? v.stringValue
      : 'integerValue' in v
        ? Number(v.integerValue)
        : 'doubleValue' in v
          ? v.doubleValue
          : 'booleanValue' in v
            ? v.booleanValue
            : 'nullValue' in v
              ? null
              : 'timestampValue' in v
                ? v.timestampValue
                : 'arrayValue' in v
                  ? (v.arrayValue.values ?? []).map(plain)
                  : 'mapValue' in v
                    ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)]))
                    : null;
  const d = await r.json();
  return Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, plain(v)]));
}

async function listDocs(name) {
  const r = await fetch(`${DB}/${name}?pageSize=200`, { headers: OWNER });
  const d = await r.json();
  return (d.documents ?? []).map((doc) => doc.name.split('/').pop());
}

async function remove(path) {
  await fetch(`${DB}/${path}`, { method: 'DELETE', headers: OWNER });
}

async function listEmployees() {
  const r = await fetch(`${DB}/employees?pageSize=200`, { headers: OWNER }).catch(() => null);
  if (!r || !r.ok) throw new Error('The local emulator is not answering. Start it first: npm run emulators');
  const j = await r.json();
  return (j.documents ?? []).map((d) => ({
    id: d.name.split('/').pop(),
    name: d.fields?.name?.stringValue ?? '',
    status: d.fields?.status?.stringValue ?? '',
    deviceUid: d.fields?.deviceUid?.stringValue ?? '',
  }));
}

function day(emp, key, extra) {
  return {
    empId: emp.id,
    name: emp.name,
    date: key,
    inAt: null,
    outAt: null,
    inDist: null,
    outDist: null,
    outs: [],
    outsideNow: false,
    lastSeenAt: null,
    gapMin: 0,
    mock: false,
    adminStatus: null,
    note: '',
    ...extra,
  };
}

const worked = (key, a, b) => ({ inAt: at(key, a), outAt: at(key, b), inDist: 12, outDist: 15, lastSeenAt: at(key, b) });

/**
 * The six days before today for one person, oldest first, one letter a day:
 * P present, L came late, H half day, A absent, C paid chhutti marked by the admin.
 */
async function seedPast(emp, plan) {
  for (let i = 0; i < 6; i++) {
    const key = keyAgo(6 - i);
    const path = `attendance/${emp.id}_${key}`;
    const kind = plan[i];
    if (kind === 'P') await put(path, day(emp, key, worked(key, '09:02', '18:05')));
    else if (kind === 'L') await put(path, day(emp, key, worked(key, '09:40', '18:10')));
    else if (kind === 'H') await put(path, day(emp, key, worked(key, '09:05', '12:30')));
    else if (kind === 'C') await put(path, day(emp, key, { adminStatus: 'leave', note: 'shaadi mein gaye' }));
    else await remove(path); // absent: no record at all
  }
}

const AUTH = 'http://127.0.0.1:9099';

/** Empties the emulator, then makes the admin and the four canteens, as the app itself would. */
async function setup() {
  await fetch(`${DB.replace('/v1/', '/emulator/v1/')}`, { method: 'DELETE' });
  await fetch(`${AUTH}/emulator/v1/projects/demo-cafeteria/accounts`, { method: 'DELETE' });
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: FIX.admin.email, password: FIX.admin.password, returnSecureToken: true }),
  });
  if (!r.ok) throw new Error(`admin sign-up: ${r.status} ${await r.text()}`);
  const { localId } = await r.json();
  await put('meta/admin', { uid: localId, email: FIX.admin.email, createdAt: new Date() });
  // The other canteens 2, 4 and 6 km north of the first.
  const north = (km) => ({ lat: FIX.zone.lat + (km * 1000) / 111320, lng: FIX.zone.lng, radius: FIX.zone.radius ?? 100 });
  await put('meta/settings', {
    canteenName: 'Meri Duty',
    zone: { lat: FIX.zone.lat, lng: FIX.zone.lng, radius: FIX.zone.radius ?? 100 },
    zone2: north(2),
    zone3: north(4),
    zone4: north(6),
    siteNames: ['Cafeteria', 'Sport Complex', 'Delhi', 'Sonipat'],
    // The first canteen opens early; the rest follow the cafe-wide timing.
    siteShifts: [
      { start: '07:30', end: '16:30' },
      { start: '', end: '' },
      { start: '', end: '' },
      { start: '', end: '' },
    ],
    shiftStart: '09:00',
    shiftEnd: '18:00',
    lateGraceMin: 15,
    halfDayHours: 4,
    weeklyOff: [],
    reportTime: '22:00',
    paidLeavePerMonth: 2,
    holidays: [],
    reportWhatsApp: '',
    adminLang: 'hinglish',
  });
  log('emulator emptied; admin and the four canteens made');
}

async function seed() {
  const now = new Date();
  const person = (id, name, phone, job, salary, upi, site) => ({ id, name, phone, job, salary, upi, site });
  const staff = [
    person('demo-sonu', 'Sonu Yadav', '9000000011', 'Cook', 16000, 'sonu.yadav@oktest', 1),
    person('demo-pooja', 'Pooja Sharma', '9000000012', 'Cashier', 14000, '', 1),
    person('demo-imran', 'Imran Khan', '9000000013', 'Waiter', 11000, 'imran.k@oktest', 2),
    person('demo-geeta', 'Geeta Devi', '9000000014', 'Safai', 9000, '', 2),
    person('demo-ravi', 'Ravi Singh', '9000000015', 'Cook', 15000, 'ravi.s@oktest', 2),
    person('demo-arjun', 'Arjun Mehta', '9000000016', 'Manager', 22000, 'arjun.m@oktest', 3),
    person('demo-kavita', 'Kavita Rani', '9000000017', 'Helper', 10000, '', 4),
  ];
  for (const s of staff) {
    await put(`employees/${s.id}`, {
      name: s.name,
      phone: s.phone,
      job: s.job,
      salary: s.salary,
      joinDate: keyAgo(6),
      bankName: '',
      accountNumber: '',
      ifsc: '',
      upiId: s.upi,
      upiName: s.upi ? s.name : '',
      status: 'approved',
      deviceUid: '',
      deviceName: '',
      createdAt: now,
      approvedAt: now,
      site: s.site,
    });
  }
  const [sonu, pooja, imran, geeta, ravi, arjun, kavita] = staff;
  await seedPast(sonu, 'PPPPPC');
  await seedPast(pooja, 'PAAAPP');
  await seedPast(imran, 'PLPPHP');
  await seedPast(geeta, 'APPPPP');
  await seedPast(ravi, 'PPPPPP');
  await seedPast(arjun, 'PPPLPP');
  await seedPast(kavita, 'PPAPPP');

  // Today: two on duty, one of them outside the zone right now, one half day by hand, one not come.
  const minsAgo = (m) => new Date(now.getTime() - m * 60000);
  // Run just after midnight and there is hardly any "today" to put behind people. The times of
  // today's punches are squeezed into whatever of the day has passed, so they stay on today's page.
  const sinceMidnight = Math.floor(((now.getTime() + IST) % 86400000) / 60000);
  const agoMs = (m) => now.getTime() - Math.max(1, Math.min(m, sinceMidnight - 1)) * 60000;
  const ago = (m) => new Date(agoMs(m));
  // A place a few metres from the middle of canteen `n` (they sit 2 km apart, going north).
  const near = (n, dLat, dLng) => ({ lastLat: FIX.zone.lat + ((n - 1) * 2000) / 111320 + dLat, lastLng: FIX.zone.lng + dLng });
  await put(`attendance/${sonu.id}_${TODAY}`, day(sonu, TODAY, { inAt: ago(52), inDist: 9, lastSeenAt: now, site: 1, ...near(1, 0.0002, -0.0002) }));
  // Ravi works at Sport Complex but was sent to Cafeteria today.
  await put(`attendance/${ravi.id}_${TODAY}`, day(ravi, TODAY, { inAt: ago(65), inDist: 20, lastSeenAt: now, site: 1, ...near(1, -0.0003, 0.0003) }));
  await put(
    `attendance/${pooja.id}_${TODAY}`,
    day(pooja, TODAY, {
      inAt: ago(140),
      inDist: 14,
      site: 1,
      lastSeenAt: now,
      outsideNow: true,
      // Out once for 18 minutes earlier, and out again now: the day's timeline and live location.
      outs: [
        { l: agoMs(95), r: agoMs(77) },
        { l: agoMs(9), r: null },
      ],
      lastLat: FIX.zone.lat + 0.0021,
      lastLng: FIX.zone.lng + 0.0013,
    })
  );
  await put(`attendance/${imran.id}_${TODAY}`, day(imran, TODAY, { adminStatus: 'half' }));
  await remove(`attendance/${geeta.id}_${TODAY}`);
  await put(`attendance/${arjun.id}_${TODAY}`, day(arjun, TODAY, { inAt: ago(75), inDist: 11, lastSeenAt: now, site: 3, ...near(3, 0.0001, 0.0002) }));
  await put(`attendance/${kavita.id}_${TODAY}`, day(kavita, TODAY, { inAt: ago(58), inDist: 16, lastSeenAt: now, site: 4, ...near(4, -0.0002, -0.0001) }));

  // Work given to staff: one open, one left over from yesterday, one finished.
  const task = (id, emp, text, due, doneAt) =>
    put(`tasks/${id}`, {
      empId: emp.id,
      name: emp.name,
      site: emp.site,
      deviceUid: `device-${emp.id}`,
      text,
      due,
      status: doneAt ? 'done' : 'open',
      createdAt: minsAgo(200),
      doneAt: doneAt ?? null,
    });
  await task('demo-task-1', sonu, 'Freezer saaf karna', TODAY);
  await task('demo-task-2', imran, 'Stock ki ginti karke likhna', keyAgo(1));
  await task('demo-task-3', arjun, 'Gas cylinder ka order dena', TODAY, minsAgo(30));

  // Two chhutti requests waiting for the admin's answer, one from each canteen.
  const ahead = (n) => new Date(Date.now() + IST + n * 86400000).toISOString().slice(0, 10);
  await put('leaves/demo-leave-1', {
    empId: sonu.id,
    name: sonu.name,
    site: 1,
    deviceUid: `device-${sonu.id}`,
    from: ahead(3),
    to: ahead(4),
    reason: 'Gaon jaana hai, bahan ki shaadi hai',
    status: 'pending',
    paid: false,
    createdAt: minsAgo(90),
    decidedAt: null,
  });
  await put('leaves/demo-leave-2', {
    empId: geeta.id,
    name: geeta.name,
    site: 2,
    deviceUid: `device-${geeta.id}`,
    from: ahead(1),
    to: ahead(1),
    reason: '',
    status: 'pending',
    paid: false,
    createdAt: minsAgo(20),
    decidedAt: null,
  });
  // Two already answered, so the history underneath has something to show.
  const back = (n) => new Date(Date.now() + IST - n * 86400000).toISOString().slice(0, 10);
  await put('leaves/demo-leave-3', {
    empId: pooja.id,
    name: pooja.name,
    site: 1,
    deviceUid: `device-${pooja.id}`,
    from: back(9),
    to: back(8),
    reason: 'Bukhar tha, doctor ne aaram bola tha',
    status: 'approved',
    paid: true,
    createdAt: minsAgo(60 * 24 * 10),
    decidedAt: minsAgo(60 * 24 * 9),
  });
  await put('leaves/demo-leave-4', {
    empId: ravi.id,
    name: ravi.name,
    site: 2,
    deviceUid: `device-${ravi.id}`,
    from: back(4),
    to: back(4),
    reason: 'Dost ki shaadi',
    status: 'rejected',
    paid: false,
    createdAt: minsAgo(60 * 24 * 6),
    decidedAt: minsAgo(60 * 24 * 5),
  });
  // One "mujhe aaj jaldi jaana hai" waiting for the admin's answer.
  await put(`earlyouts/${imran.id}_${TODAY}`, {
    empId: imran.id,
    name: imran.name,
    site: 2,
    deviceUid: `device-${imran.id}`,
    date: TODAY,
    reason: 'Bachche ko hospital le jaana hai',
    status: 'pending',
    createdAt: minsAgo(25),
    decidedAt: null,
  });

  log('sample staff written:', staff.map((s) => s.name).join(', '));
}

// ---------- the browser, over its DevTools connection ----------

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.waiting = new Map();
    this.handlers = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.waiting.has(m.id)) {
        const { resolve: ok, reject } = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if (m.error) reject(new Error(m.error.message));
        else ok(m.result);
      } else if (m.method) {
        for (const h of this.handlers) h(m);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((ok, reject) => {
      this.waiting.set(id, { resolve: ok, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

const phone = (cdp, width, height) =>
  cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });

async function openBrowser() {
  if (!BROWSER) throw new Error('Chrome or Edge was not found. Give its path in the CHROME environment variable.');
  rmSync(PROFILE, { recursive: true, force: true });
  mkdirSync(PROFILE, { recursive: true });
  const proc = spawn(
    BROWSER,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let url = null;
  for (let i = 0; i < 60 && !url; i++) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      url = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? null;
    } catch {
      // not up yet
    }
  }
  if (!url) throw new Error('The browser did not start.');
  const ws = new WebSocket(url);
  await new Promise((ok, reject) => {
    ws.addEventListener('open', ok);
    ws.addEventListener('error', () => reject(new Error('Could not connect to the browser.')));
  });
  const cdp = new Cdp(ws);
  cdp.handlers.push((m) => {
    if (m.method === 'Page.javascriptDialogOpening') {
      log('  the page says:', JSON.stringify(m.params.message).slice(0, 160));
      void cdp.send('Page.handleJavaScriptDialog', { accept: true });
    }
  });
  // Anything the app itself complains about while the pictures are taken is collected and listed at
  // the end, so a walk through the screens is also a check for hidden errors.
  cdp.handlers.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      pageErrors.add('crash: ' + String(d.exception?.description ?? d.text).split('\n')[0].slice(0, 300));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      pageErrors.add('error: ' + text.split('\n')[0].slice(0, 300));
    }
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await phone(cdp, 390, 844);
  return { cdp, proc };
}

function driver(cdp) {
  const js = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const el = (id) => `document.querySelector('[data-testid=${JSON.stringify(id)}]')`;
  const waitFor = async (expr, what, ms = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await js(`!!(${expr})`)) return;
      await sleep(200);
    }
    throw new Error(`"${what}" never came on screen`);
  };
  const waitId = (id, ms) => waitFor(el(id), id, ms);
  const seen = (text) =>
    `[...document.querySelectorAll('[dir="auto"]')].filter((e) => e.textContent.trim() === ${JSON.stringify(text)} && e.getClientRects().length > 0)`;
  const click = async (id) => {
    await waitId(id);
    await js(`${el(id)}.click()`);
  };
  /** Presses the control that carries these exact words: the last one on screen, or with `first` the first. */
  const clickText = async (text, first = false) => {
    await waitFor(`${seen(text)}.length`, text);
    await js(`(() => { const all = ${seen(text)}; const e = all[${first ? '0' : 'all.length - 1'}]; (e.closest('[role="button"],[tabindex="0"]') || e).click(); })()`);
  };
  const type = async (id, text) => {
    await waitId(id);
    await js(`(() => { const e = ${el(id)}; e.focus(); if (e.select) e.select(); })()`);
    await cdp.send('Input.insertText', { text });
  };
  const save = (name, data) => {
    writeFileSync(join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    log('  saved', name);
  };
  const shot = async (name) => save(name, (await cdp.send('Page.captureScreenshot', { format: 'png' })).data);
  /** Only the top of the screen. */
  const shotTop = async (name, width, height) =>
    save(name, (await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } })).data);
  const go = (url) => cdp.send('Page.navigate', { url });
  /** Scrolls the page's own scroller (the tallest scrolling part) to a position. */
  const scrollTo = (y) =>
    js(
      `(() => { const c = [...document.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 30 && /(auto|scroll)/.test(getComputedStyle(d).overflowY)); c.sort((a, b) => b.clientHeight - a.clientHeight); if (c[0]) c[0].scrollTop = ${y}; })()`
    );
  const onScreen = () => js(`[...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')).slice(0, 60).join(' ')`);
  return { js, waitId, click, clickText, type, shot, shotTop, go, scrollTo, onScreen };
}

/** Opens the app as the admin. A fresh browser shows the first screen and is signed in from it. */
async function openAsAdmin(d, firstShot) {
  await d.go(ADMIN_SITE);
  await d.waitId('go-admin', 120000);
  if (firstShot) {
    await sleep(3200);
    await d.shot('01-welcome');
  }
  await d.click('go-admin');
  await d.type('a-email', FIX.admin.email);
  await d.type('a-pass', FIX.admin.password);
  await d.click('a-submit');
  await d.waitId('tab-home', 30000);
  await sleep(4200);
}

async function adminPictures(d) {
  log('admin screens');
  await openAsAdmin(d, true);
  await d.shot('02-dashboard');
  await d.scrollTo(520);
  await sleep(900);
  await d.shot('02b-dashboard-canteens');
  await d.scrollTo(1100);
  await sleep(900);
  await d.shot('02c-dashboard-sections');
  await d.scrollTo(0);
  // The canteen switch is at the top; the same words lower down are people's canteen labels.
  await d.clickText('Sport Complex', true);
  await sleep(1800);
  await d.shot('02d-dashboard-one-canteen');
  await d.clickText('Sabhi', true);
  await sleep(1200);

  // A reload closes whatever sheet is open; the admin stays signed in.
  const open = async (ids, wait) => {
    await d.go(ADMIN_SITE);
    for (const id of ids) {
      await d.waitId(id, 60000);
      await sleep(500);
      await d.click(id);
    }
    if (wait) await d.waitId(wait, 30000);
    await sleep(2000);
  };

  await open(['tab-attendance'], 'open-mark');
  await d.shot('03-attendance');
  await d.click('stat-came');
  await sleep(1800);
  await d.shot('03d-aaye-ki-list');
  await d.go(ADMIN_SITE);
  await d.waitId('stat-notin', 60000);
  await d.click('stat-notin');
  await sleep(1800);
  await d.shot('03e-nahi-aaye-ki-list');
  await open(['tab-attendance'], 'open-mark');
  await d.scrollTo(330);
  await sleep(700);
  await d.shot('03b-attendance-list');
  await d.scrollTo(0);
  await d.click('day-Pooja Sharma').catch(() => log('  (Pooja\'s row was not found)'));
  await sleep(2200);
  await d.shot('03c-day-timeline-and-map');
  await open(['tab-attendance'], 'open-mark');
  await d.click('open-mark');
  await sleep(1600);
  await d.shot('04-attendance-by-hand');
  // Stepping back a day: the admin can put right an attendance that was missed.
  await open(['tab-attendance'], 'open-mark');
  await d.click('step-day-prev');
  await sleep(2200);
  await d.shot('04b-pichhla-din');

  await open(['tab-leaves']);
  await d.shot('05-chhutti');
  await d.shot('05d-jaldi-jaane-ki-request');
  await d.scrollTo(700);
  await sleep(900);
  await d.shot('05b-chhutti-history');
  await d.scrollTo(0);
  await d.click('leave-open').catch(() => log('  (no request was waiting)'));
  await sleep(2600);
  await d.shot('05c-chhutti-kitna-katega');
  // A reload closes the sheet and leaves the next pictures clean.
  await d.go(ADMIN_SITE);
  await d.waitId("tab-leaves", 60000);
  await d.scrollTo(0);

  await open(['tab-payroll'], 'month-Sonu Yadav');
  await d.shot('06-payroll');
  await put('meta/settings', { payMode: 'day' }, ['payMode']);
  await sleep(2000);
  await d.shot('06b-payroll-roz-ka');
  await put('meta/settings', { payMode: 'month' }, ['payMode']);
  await sleep(1500);
  await d.click('month-Sonu Yadav');
  await sleep(2600);
  await d.shot('07-salary-and-qr');

  await open(['tab-more'], 'more-tasks');
  await d.shot('08-aur');

  // The map needs the internet for its pictures of the streets; the dots and rings do not.
  await open(['tab-more', 'more-map'], 'map-fit');
  await sleep(6000);
  await d.shot('08b-map-all');
  await d.clickText('Cafeteria', true);
  await sleep(5000);
  await d.shot('08c-map-one-canteen');
  await d.click('map-Pooja Sharma');
  await sleep(3500);
  await d.shot('08d-map-one-person');

  await open(['tab-more', 'more-tasks'], 'task-new');
  await d.shot('09-tasks');
  await d.click('task-new');
  await sleep(1500);
  await d.shot('09b-task-new');

  await open(['tab-more', 'more-report']);
  await d.shot('10-report-daily');
  // a day that is over, so Late / Jaldi gaye / half day all show up on finished rows
  for (let i = 0; i < 2; i++) {
    await d.js(`document.querySelector('[aria-label="Pichhla"]')?.click()`);
    await sleep(1400);
  }
  await d.scrollTo(560);
  await sleep(800);
  await d.shot('10b-report-pichhla-din');

  await open(['tab-more', 'more-staff'], 'staff-Sonu Yadav');
  await d.shot('11-staff-list');
  await d.click('staff-Sonu Yadav');
  await sleep(2200);
  await d.shot('11b-staff-details');
  await d.scrollTo(700);
  await sleep(1400);
  await d.shot('11c-staff-poora-hisaab');
  await d.scrollTo(1500);
  await sleep(900);
  await d.shot('11d-staff-chhuttiyan');
  await d.scrollTo(0);

  await open(['tab-more', 'more-settings']);
  await d.shot('12-settings');
  await d.scrollTo(600);
  await sleep(900);
  await d.shot('12b-settings-canteens');
  await d.scrollTo(1700);
  await sleep(900);
  await d.shot('12c-settings-more');

  // Where the admin hands the newer app file to everybody else.
  await d.js(`document.querySelector('[data-testid="zone1-start"]')?.scrollIntoView({ block: 'center' })`);
  await sleep(900);
  await d.shot('12f-settings-canteen-time');
  await d.js(`document.querySelector('[data-testid="new-app-url"]')?.scrollIntoView({ block: 'center' })`);
  await sleep(900);
  await d.shot('12d-settings-new-app');
  await d.js(`document.querySelector('[data-testid="logout"]')?.scrollIntoView({ block: 'end' })`);
  await sleep(900);
  await d.shot('12e-settings-salary-hisaab');
}

async function staffPictures(d) {
  log('staff screens');
  // Start clean, so that this can be run again and again.
  for (const old of (await listEmployees()).filter((e) => e.name === NEW_STAFF)) {
    for (let n = 0; n <= 6; n++) await remove(`attendance/${old.id}_${keyAgo(n)}`);
    await remove(`employees/${old.id}`);
  }

  await d.go(STAFF_SITE);
  await d.waitId('go-employee', 120000);
  await d.js(`localStorage.setItem('devLocation', '${FIX.zone.lat},${FIX.zone.lng},10')`);
  await d.click('go-employee');
  await d.waitId('e-email', 30000);
  await sleep(1500);
  await d.shot('10b-staff-login');
  // First time: make the account. If it is already in the emulator, log in with it instead.
  await d.click('e-toggle');
  await sleep(700);
  await d.type('e-email', FIX.staff.email);
  await d.type('e-pass', FIX.staff.password);
  await d.type('e-pass2', FIX.staff.password);
  await sleep(400);
  await d.shot('10c-account-banayein');
  await d.click('e-submit');
  await sleep(3500);
  if (await d.js(`!!document.querySelector('[data-testid="e-submit"]')`)) {
    log('  (that email already exists here, logging in with it)');
    await d.click('e-toggle');
    await sleep(600);
    await d.type('e-email', FIX.staff.email);
    await d.type('e-pass', FIX.staff.password);
    await d.click('e-submit');
  }
  await d.waitId('f-submit', 30000);
  await sleep(1200);
  await d.type('f-name', NEW_STAFF);
  await d.type('f-phone', '9000000022');
  await d.type('f-salary', '13000');
  await d.type('f-join', dmy(keyAgo(6)));
  await d.type('f-upi', 'aman.verma@oktest');
  await d.click('f-site-2');
  await sleep(600);
  await d.scrollTo(0);
  await sleep(500);
  await d.shot('11-staff-form');
  await d.click('f-submit');
  await sleep(4500);
  await d.shot('12-waiting-for-admin');

  let me = null;
  for (let i = 0; i < 40 && !me; i++) {
    me = (await listEmployees()).find((e) => e.name === NEW_STAFF) ?? null;
    if (!me) await sleep(500);
  }
  if (!me) throw new Error('The form was sent but never reached the database.');
  await seedPast({ id: me.id, name: NEW_STAFF }, 'PPLPAP');
  // What the admin does on the Staff tab: manzoor karein.
  await put(`employees/${me.id}`, { status: 'approved', approvedAt: new Date(), joinDate: keyAgo(6) }, ['status', 'approvedAt', 'joinDate']);
  await d.waitId('punch-in', 40000);
  await sleep(3800);
  await d.shot('13-home-before-in');
  await d.click('punch-in');
  await d.waitId('punch-out', 40000);
  await sleep(5200);
  await d.shot('14-home-on-duty');
  // Work the admin gave, as the staff member sees it on their own phone.
  me = (await listEmployees()).find((e) => e.name === NEW_STAFF);
  await put(`tasks/demo-task-mine`, {
    empId: me.id,
    name: NEW_STAFF,
    site: 2,
    deviceUid: me.deviceUid,
    text: 'Counter aur fridge saaf karna',
    due: TODAY,
    status: 'open',
    createdAt: new Date(),
    doneAt: null,
  });
  // The phone-settings buttons. A browser has none of those settings, so they are drawn as a phone
  // with nothing set yet would draw them (see PREVIEW in src/screens/PhoneReady.tsx).
  await d.scrollTo(420);
  await sleep(1500);
  await d.shot('14b-home-allow-and-task');
  await d.scrollTo(0);

  // The admin has published a newer app file. The browser counts as holding the very first one
  // (see src/lib/ota.web.ts), so the card appears; it is taken back so the other pictures are clean.
  await put('meta/settings', { newAppCode: 2, newAppUrl: 'https://expo.dev/artifacts/eas/demo.apk' }, ['newAppCode', 'newAppUrl']);
  await sleep(1800);
  await d.shot('14c-naya-app');
  await put('meta/settings', { newAppCode: 0, newAppUrl: '' }, ['newAppCode', 'newAppUrl']);
  await sleep(1200);

  // Going home before duty is over: the cup asks the admin instead of punching out. The cafe's
  // finishing time is pushed late so this reads the same whatever time of day the run happens.
  await put('meta/settings', { shiftEnd: '23:59' }, ['shiftEnd']);
  await sleep(1800);
  await d.click('punch-out');
  await sleep(1500);
  await d.shot('14d-jaldi-jaane-ki-ijazat');
  await d.type('early-reason', 'Tabiyat theek nahi hai, ghar jaana hai');
  await sleep(400);
  await d.click('early-send');
  await sleep(3000);
  await d.shot('14e-ijazat-ka-intezaar');
  // The admin says yes from their own phone; the staff screen changes by itself.
  {
    const mine = (await listEmployees()).find((e) => e.name === NEW_STAFF);
    await put(`earlyouts/${mine.id}_${TODAY}`, { status: 'approved', decidedAt: new Date() }, ['status', 'decidedAt']);
  }
  await sleep(2500);
  await d.shot('14f-ijazat-mil-gayi');
  await put('meta/settings', { shiftEnd: '18:00' }, ['shiftEnd']);
  await sleep(1200);

  await d.click('tab-attendance');
  await sleep(2200);
  await d.shot('15-staff-attendance');
  await d.scrollTo(420);
  await sleep(800);
  await d.shot('15b-staff-timeline');

  await d.click('tab-leave');
  await d.waitId('leave-ask', 30000);
  await sleep(1500);
  await d.shot('16-staff-chhutti');
  // Asking for chhutti: the sheet, then the request waiting.
  await d.click('leave-ask');
  await sleep(1200);
  await d.shot('16b-chhutti-maangein');
  await d.click('leave-send');
  await sleep(2500);
  await d.shot('16c-chhutti-bheji');

  await d.click('tab-salary');
  await sleep(2200);
  await d.shot('17-staff-salary');
  await d.scrollTo(420);
  await sleep(1200);
  await d.shot('17c-roz-ka-hisaab');
  await d.scrollTo(900);
  await sleep(800);
  await d.shot('17b-staff-salary-upi');

  await d.click('tab-home');
  await sleep(1500);
  await d.clickText('हिंदी').catch(() => log('  (the language switch was not found)'));
  await sleep(2500);
  await d.scrollTo(0);
  await sleep(600);
  await d.shot('18-home-hindi');
}

/** The admin's first screen on phones of three widths, top part only. */
/**
 * Not pictures: presses the buttons that write, and reads the database back to see that what the
 * admin typed is really there. Run it last, because answering a chhutti changes the seeded days.
 */
async function checkWriting(d) {
  log('checking what the buttons write');
  const fail = [];
  const ok = (what, got, want) => {
    const same = JSON.stringify(got) === JSON.stringify(want);
    log(`  ${same ? 'ok  ' : 'BAD '} ${what}`, same ? '' : `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
    if (!same) fail.push(what);
  };

  // 1. A canteen's own duty hours. The admin may already be signed in from the pictures before.
  await d.go(ADMIN_SITE);
  await sleep(3000);
  if (!(await d.js(`!!document.querySelector('[data-testid="tab-more"]')`))) await openAsAdmin(d, true);
  await d.waitId('tab-more', 60000);
  await d.click('tab-more');
  await d.click('more-settings');
  await d.waitId('zone2-start', 60000);
  await d.type('zone2-start', '10:15');
  await d.type('zone2-end', '19:45');
  await d.click('zone2-time-save');
  await sleep(2500);
  const settings = await get('meta/settings');
  ok("canteen 2's hours were saved", settings.siteShifts?.[1], { start: '10:15', end: '19:45' });

  // 2. Touching the day's figures opens the names behind them.
  await d.go(ADMIN_SITE);
  await d.waitId('stat-came', 60000);
  const rows = () => d.js(`[...document.querySelectorAll('[data-testid^="day-"]')].filter((e) => e.getClientRects().length > 0).length`);
  // The figure counts up when it appears, so it is read once it has stopped moving.
  const figure = async (id) => {
    let last = -1;
    for (let i = 0; i < 20; i++) {
      const now = await d.js(
        `(() => { const e = document.querySelector('[data-testid=${JSON.stringify(id)}]'); return e ? Number(e.textContent.replace(/[^0-9]/g, '')) : -1; })()`
      );
      if (now === last) return now;
      last = now;
      await sleep(400);
    }
    return last;
  };
  const came = await figure('stat-came');
  await d.click('stat-came');
  await sleep(2000);
  ok("the people behind \"Aaye\" are listed", await rows(), came);
  await d.go(ADMIN_SITE);
  await d.waitId('stat-notin', 60000);
  const away = await figure('stat-notin');
  await d.click('stat-notin');
  await sleep(2000);
  ok('the people behind "Nahi aaye" are listed', await rows(), away);

  // 3. "Haan, jaa sakte hain": the admin's yes reaches the staff member's request.
  await d.go(ADMIN_SITE);
  await d.waitId('tab-leaves', 60000);
  await d.click('tab-leaves');
  await d.click('early-yes-demo-imran');
  await sleep(2500);
  const early = await get(`earlyouts/demo-imran_${TODAY}`);
  ok('jaldi jaane ki ijazat mil gayi', early?.status, 'approved');

  // 4. Saying yes to a chhutti marks those days by itself, so the salary is cut without anyone
  //    touching the attendance.
  const before = await listDocs('attendance');
  await d.go(ADMIN_SITE);
  await d.waitId('tab-leaves', 60000);
  await d.click('tab-leaves');
  await d.click('leave-open');
  await d.waitId('leave-yes', 30000);
  await d.click('leave-yes');
  await sleep(3500);
  const answered = [];
  for (const id of await listDocs('leaves')) {
    const r = await get(`leaves/${id}`);
    if (r.status === 'approved' && r.paid === false) answered.push(r);
  }
  ok('the chhutti was marked answered', answered.length > 0, true);
  const added = (await listDocs('attendance')).filter((id) => !before.includes(id));
  let marked = 0;
  for (const id of added) {
    const a = await get(`attendance/${id}`);
    if (a.adminStatus === 'absent') marked++;
  }
  ok('its days were marked so the pay is cut', marked > 0, true);

  if (fail.length > 0) throw new Error('these did not work: ' + fail.join('; '));
  log('everything written and read back correctly.');
}

async function widthPictures(d, cdp) {
  log('three widths');
  await d.go(ADMIN_SITE);
  // Signed in already when the admin screens ran before this; otherwise sign in now.
  const signedIn = await d.waitId('tab-home', 15000).then(
    () => true,
    () => false
  );
  if (!signedIn) await openAsAdmin(d, false);
  else await sleep(4200);
  for (const w of [390, 360, 320]) {
    await phone(cdp, w, 760);
    await sleep(1800);
    await d.shotTop(`19-dashboard-${w}-wide`, w, 420);
  }
  await phone(cdp, 390, 844);
}

mkdirSync(OUT, { recursive: true });
await listEmployees(); // stops here, with a plain message, when the emulator is not running
if (parts.includes('setup')) await setup();
if (parts.includes('seed')) await seed();

if (parts.some((p) => p !== 'seed')) {
  const { cdp, proc } = await openBrowser();
  const d = driver(cdp);
  try {
    if (parts.includes('admin')) await adminPictures(d);
    if (parts.includes('staff')) await staffPictures(d);
    if (parts.includes('widths')) await widthPictures(d, cdp);
    if (parts.includes('check')) await checkWriting(d);
    log('Pictures are in', OUT);
    log(pageErrors.size === 0 ? 'No errors from the app.' : `${pageErrors.size} kinds of error from the app:`);
    for (const e of pageErrors) log('  -', e);
  } catch (e) {
    process.exitCode = 1;
    log('STOPPED:', e.message);
    try {
      log('  on screen:', await d.onScreen());
      await d.shot('zz-where-it-stopped');
    } catch {
      // nothing more to show
    }
  }
  try {
    await cdp.send('Browser.close');
  } catch {
    // already closed
  }
  await sleep(500);
  proc.kill();
}
