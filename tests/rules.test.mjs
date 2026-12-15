// Checks firestore.rules against the local Firebase emulators, using real sign-ins.
// Start the emulators first:  npx firebase-tools emulators:start --project demo-cafeteria --only auth,firestore
import assert from 'node:assert/strict';
import { before, test } from 'node:test';

import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInAnonymously,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT = 'demo-cafeteria';
const HOST = '127.0.0.1';

function today() {
  const d = new Date(Date.now() + 330 * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function client(name) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${HOST}:9099`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, HOST, 8080);
  return { app, auth, db };
}

async function denied(promise, what) {
  await assert.rejects(promise, (e) => e.code === 'permission-denied', `should be refused: ${what}`);
}

function application(uid, over = {}) {
  return {
    name: 'Rahul',
    phone: '9999999999',
    job: 'Cook',
    salary: 12000,
    joinDate: '2026-01-01',
    bankName: 'Test Bank',
    accountNumber: '000011112222',
    ifsc: 'TEST0000001',
    deviceName: 'Test phone',
    status: 'pending',
    deviceUid: uid,
    createdAt: serverTimestamp(),
    ...over,
  };
}

function dayRecord(empId, date, over = {}) {
  return {
    empId,
    name: 'Rahul',
    date,
    inAt: serverTimestamp(),
    outAt: null,
    inDist: 12,
    outDist: null,
    site: 1,
    outs: [],
    outsideNow: false,
    lastSeenAt: Date.now(),
    gapMin: 0,
    mock: false,
    adminStatus: null,
    note: '',
    ...over,
  };
}

const admin = client('admin');
const other = client('other-email-user');
const e1 = client('employee-1');
const e2 = client('employee-2');
let adminUid, e1Uid, e2Uid, emp1Id;
const date = today();

before(async () => {
  await fetch(`http://${HOST}:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  adminUid = (await createUserWithEmailAndPassword(admin.auth, 'owner@example.test', 'test-pass-1')).user.uid;
  await createUserWithEmailAndPassword(other.auth, 'someone@example.test', 'test-pass-2');
  e1Uid = (await signInAnonymously(e1.auth)).user.uid;
  e2Uid = (await signInAnonymously(e2.auth)).user.uid;
});

test('admin: only the first email account can become admin, and it is permanent', async () => {
  await denied(setDoc(doc(e1.db, 'meta/admin'), { uid: e1Uid, email: 'x' }), 'a staff phone claiming admin');
  await denied(setDoc(doc(admin.db, 'meta/admin'), { uid: 'someone-else', email: 'x' }), 'claiming admin for another uid');
  await setDoc(doc(admin.db, 'meta/admin'), { uid: adminUid, email: 'owner@example.test', createdAt: serverTimestamp() });
  await denied(
    setDoc(doc(other.db, 'meta/admin'), { uid: other.auth.currentUser.uid, email: 'someone@example.test' }),
    'a second person claiming admin'
  );
  await denied(updateDoc(doc(admin.db, 'meta/admin'), { email: 'changed' }), 'changing the admin record');
  await denied(deleteDoc(doc(admin.db, 'meta/admin')), 'deleting the admin record');
});

test('settings: admin writes, everyone signed in reads', async () => {
  await setDoc(doc(admin.db, 'meta/settings'), { canteenName: 'Meri Duty', zone: { lat: 28.6, lng: 77.2, radius: 100 } });
  assert.equal((await getDoc(doc(e1.db, 'meta/settings'))).data().canteenName, 'Meri Duty');
  await denied(setDoc(doc(e1.db, 'meta/settings'), { zone: null }), 'staff changing settings');
  await denied(setDoc(doc(other.db, 'meta/settings'), { zone: null }), 'non-admin email user changing settings');
  await setDoc(doc(admin.db, 'meta/push'), { tokens: ['ExponentPushToken[test]'] });
  assert.deepEqual((await getDoc(doc(e1.db, 'meta/push'))).data().tokens, ['ExponentPushToken[test]']);
  await denied(setDoc(doc(e1.db, 'meta/push'), { tokens: [] }), 'staff changing notification addresses');
});

test('applying: a phone can apply only as itself and only as pending', async () => {
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { status: 'approved' })), 'applying as already approved');
  await denied(addDoc(collection(e1.db, 'employees'), application(e2Uid)), 'applying for another phone');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { name: '' })), 'applying with no name');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { salary: -5 })), 'negative salary');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { extra: 1 })), 'unknown fields');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { upiId: 'x'.repeat(81) })), 'over-long UPI address');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { upiId: 5 })), 'UPI address that is not text');
  await denied(addDoc(collection(e1.db, 'employees'), application(e1Uid, { site: 5 })), 'a canteen that does not exist');
  // Saying which canteen is accepted.
  const withSite = await addDoc(collection(e1.db, 'employees'), application(e1Uid, { site: 4 }));
  await deleteDoc(doc(admin.db, 'employees', withSite.id));
  // An application with a UPI address is accepted, and so is one without (what the first app version sends).
  const withUpi = await addDoc(collection(e1.db, 'employees'), application(e1Uid, { upiId: 'rahul@okbank', upiName: 'Rahul' }));
  await deleteDoc(doc(admin.db, 'employees', withUpi.id));
  emp1Id = (await addDoc(collection(e1.db, 'employees'), application(e1Uid))).id;

  const mine = await getDocs(query(collection(e1.db, 'employees'), where('deviceUid', '==', e1Uid)));
  assert.equal(mine.size, 1);
  await denied(getDoc(doc(e2.db, 'employees', emp1Id)), "reading someone else's record");
  await denied(getDocs(collection(e2.db, 'employees')), 'staff listing all employees');
  assert.equal((await getDocs(collection(admin.db, 'employees'))).size, 1);
});

test('applying: a phone cannot approve itself, and can fix its application only until approved', async () => {
  const ref = doc(e1.db, 'employees', emp1Id);
  await denied(updateDoc(ref, { status: 'approved' }), 'self-approval');
  await updateDoc(ref, { name: 'Rahul Kumar' }); // still pending: allowed
  await denied(setDoc(doc(e1.db, 'attendance', `${emp1Id}_${date}`), dayRecord(emp1Id, date)), 'punching before approval');

  await updateDoc(doc(admin.db, 'employees', emp1Id), { status: 'approved', salary: 11000 });
  await denied(updateDoc(ref, { salary: 99000 }), 'changing own salary after approval');
  await denied(updateDoc(ref, { name: 'X' }), 'editing own record after approval');
  assert.equal((await getDoc(ref)).data().salary, 11000);
});

test('UPI: an approved employee can change only their own UPI address', async () => {
  const ref = doc(e1.db, 'employees', emp1Id);
  await updateDoc(ref, { upiId: 'rahul@okbank', upiName: 'Rahul Kumar', upiUpdatedAt: serverTimestamp() });
  assert.equal((await getDoc(doc(admin.db, 'employees', emp1Id))).data().upiId, 'rahul@okbank');
  await updateDoc(ref, { upiId: '', upiName: '', upiUpdatedAt: serverTimestamp() }); // taking it off again

  await denied(updateDoc(ref, { upiId: 'a@b', upiName: '', upiUpdatedAt: Timestamp.fromMillis(Date.now() - 86400000) }), "UPI change with the phone's own time");
  await denied(updateDoc(ref, { upiId: 'a@b', upiName: '', upiUpdatedAt: serverTimestamp(), salary: 99000 }), 'salary change hidden in a UPI change');
  await denied(updateDoc(ref, { upiId: 'a@b', upiName: '', upiUpdatedAt: serverTimestamp(), status: 'approved', deviceUid: e2Uid }), 'handing the record to another phone');
  await denied(updateDoc(ref, { upiId: 'x'.repeat(81), upiName: '', upiUpdatedAt: serverTimestamp() }), 'over-long UPI address');
  await denied(updateDoc(ref, { upiId: 7, upiName: '', upiUpdatedAt: serverTimestamp() }), 'UPI address that is not text');
  await denied(updateDoc(doc(e2.db, 'employees', emp1Id), { upiId: 'thief@okbank', upiName: '', upiUpdatedAt: serverTimestamp() }), "changing someone else's UPI address");
  assert.equal((await getDoc(doc(admin.db, 'employees', emp1Id))).data().upiId, '');
});

test('staff without a phone: only the admin can add them, and nobody can act as them', async () => {
  const noPhone = { ...application(''), status: 'approved', upiId: '', upiName: '', deviceName: '', approvedAt: serverTimestamp() };
  await denied(addDoc(collection(e1.db, 'employees'), noPhone), 'a staff phone adding approved staff');
  await denied(addDoc(collection(other.db, 'employees'), noPhone), 'a non-admin email user adding staff');
  const id = (await addDoc(collection(admin.db, 'employees'), noPhone)).id;

  await denied(getDoc(doc(e1.db, 'employees', id)), 'a staff phone reading the phone-less record');
  await denied(setDoc(doc(e1.db, 'attendance', `${id}_${date}`), dayRecord(id, date)), 'punching as phone-less staff');
  await denied(updateDoc(doc(e1.db, 'employees', id), { upiId: 'a@b', upiName: '', upiUpdatedAt: serverTimestamp() }), 'setting UPI for phone-less staff');
  // The admin marks their day by hand.
  await setDoc(doc(admin.db, 'attendance', `${id}_${date}`), dayRecord(id, date, { inAt: null, adminStatus: 'present' }));
  await deleteDoc(doc(admin.db, 'attendance', `${id}_${date}`));
  await deleteDoc(doc(admin.db, 'employees', id));
});

test('punch IN: only own record, only today, only with the server clock', async () => {
  const yesterday = (() => {
    const d = new Date(Date.now() + 330 * 60000 - 86400000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  })();
  const ref = doc(e1.db, 'attendance', `${emp1Id}_${date}`);

  await denied(setDoc(doc(e1.db, 'attendance', `${emp1Id}_${yesterday}`), dayRecord(emp1Id, yesterday)), 'back-dated punch');
  await denied(
    setDoc(ref, dayRecord(emp1Id, date, { inAt: Timestamp.fromMillis(Date.now() - 3 * 3600000) })),
    "punch with the phone's own (earlier) time"
  );
  await denied(setDoc(ref, dayRecord(emp1Id, date, { adminStatus: 'present' })), 'punch that sets an admin status');
  await denied(setDoc(ref, dayRecord(emp1Id, date, { outAt: serverTimestamp() })), 'IN and OUT in one go');
  await denied(setDoc(doc(e2.db, 'attendance', `${emp1Id}_${date}`), dayRecord(emp1Id, date)), 'punching for someone else');
  await denied(setDoc(doc(e1.db, 'attendance', `other_${date}`), dayRecord(emp1Id, date)), 'record id that does not match');

  // The punch carries where the phone was, so the admin's map has the dot at once.
  await setDoc(ref, dayRecord(emp1Id, date, { lastLat: 28.61, lastLng: 77.2 }));
  const saved = (await getDoc(ref)).data();
  assert.ok(Math.abs(saved.inAt.toMillis() - Date.now()) < 60000, 'IN time is the server time');
});

test('on duty: phone can report zone exits, nothing else', async () => {
  const ref = doc(e1.db, 'attendance', `${emp1Id}_${date}`);
  const now = Date.now();
  await updateDoc(ref, { outs: [{ l: now - 600000, r: null }], outsideNow: true, lastSeenAt: now, gapMin: 0, mock: false });
  await updateDoc(ref, { outs: [{ l: now - 600000, r: now }], outsideNow: false, lastSeenAt: now });

  await denied(updateDoc(ref, { adminStatus: 'present' }), 'staff setting admin status');
  await denied(updateDoc(ref, { note: 'hi' }), 'staff writing a note');
  await denied(updateDoc(ref, { inAt: serverTimestamp() }), 'moving the IN time');
  await denied(updateDoc(ref, { inAt: null }), 'clearing the IN time');
  await denied(updateDoc(ref, { date: '2026-01-01' }), 'changing the date');
  await denied(updateDoc(ref, { outs: 'x' }), 'outs that is not a list');
  // Which canteen: only canteen 1 or 2.
  await updateDoc(ref, { site: 3 });
  await updateDoc(ref, { site: 1 });
  await denied(updateDoc(ref, { site: 5 }), 'a canteen that does not exist');
  await denied(updateDoc(ref, { site: 'x' }), 'a canteen that is not a number');
  await denied(updateDoc(doc(e2.db, 'attendance', `${emp1Id}_${date}`), { lastSeenAt: now }), "updating someone else's record");
});

test('punch OUT: once, with the server clock', async () => {
  const ref = doc(e1.db, 'attendance', `${emp1Id}_${date}`);
  await denied(updateDoc(ref, { outAt: Timestamp.fromMillis(Date.now() + 5 * 3600000) }), "OUT with the phone's own (later) time");
  await updateDoc(ref, { outAt: serverTimestamp(), outDist: 20, outsideNow: false, lastSeenAt: Date.now() });
  await denied(updateDoc(ref, { outAt: serverTimestamp() }), 'second OUT');
  await denied(updateDoc(ref, { outAt: null }), 'undoing OUT');
});

test('payroll: only the admin writes advances and "salary paid"; staff read only their own', async () => {
  const month = date.slice(0, 7);
  const payId = `${emp1Id}_${month}`;
  const record = { empId: emp1Id, month, advances: [{ id: 'a1', date, amount: 1000, note: 'dawai' }], paid: null };
  await denied(setDoc(doc(e1.db, 'payroll', payId), record), 'staff writing their own advance');
  await denied(setDoc(doc(other.db, 'payroll', payId), record), 'non-admin email user writing payroll');
  // Nothing written yet: the employee's read must come back empty, not refused.
  assert.equal((await getDoc(doc(e1.db, 'payroll', payId))).exists(), false);

  await setDoc(doc(admin.db, 'payroll', payId), record);
  await setDoc(doc(admin.db, 'payroll', payId), { paid: { at: serverTimestamp(), amount: 10000, via: 'upi' } }, { merge: true });
  const mine = (await getDoc(doc(e1.db, 'payroll', payId))).data();
  assert.equal(mine.advances[0].amount, 1000);
  assert.equal(mine.paid.amount, 10000);

  await denied(getDoc(doc(e2.db, 'payroll', payId)), "reading someone else's payroll");
  await denied(getDoc(doc(other.db, 'payroll', payId)), 'non-admin email user reading payroll');
  await denied(getDocs(query(collection(e1.db, 'payroll'), where('month', '==', month))), 'staff listing payroll');
  await denied(updateDoc(doc(e1.db, 'payroll', payId), { paid: null }), 'staff un-marking a payment');
  await denied(deleteDoc(doc(e1.db, 'payroll', payId)), 'staff deleting payroll');
  assert.equal((await getDocs(query(collection(admin.db, 'payroll'), where('month', '==', month)))).size, 1);
});

test('reading attendance: own days by id, never the whole list', async () => {
  assert.ok((await getDoc(doc(e1.db, 'attendance', `${emp1Id}_${date}`))).exists());
  // A day with no record must read as "nothing there", not as an error (the month view relies on it).
  assert.equal((await getDoc(doc(e1.db, 'attendance', `${emp1Id}_2026-01-15`))).exists(), false);
  await denied(getDoc(doc(e2.db, 'attendance', `${emp1Id}_${date}`)), "reading someone else's day");
  await denied(getDocs(query(collection(e1.db, 'attendance'), where('date', '==', date))), 'staff listing the day');
  await denied(getDocs(collection(other.db, 'attendance')), 'non-admin email user listing attendance');

  const day = await getDocs(query(collection(admin.db, 'attendance'), where('date', '==', date)));
  assert.equal(day.size, 1);
  const month = await getDocs(
    query(collection(admin.db, 'attendance'), where('date', '>=', `${date.slice(0, 7)}-01`), where('date', '<=', `${date.slice(0, 7)}-31`))
  );
  assert.equal(month.size, 1);
});

test('chhutti: a phone asks only for itself, and only the admin answers', async () => {
  const req = (over = {}) => ({
    empId: emp1Id,
    name: 'Rahul',
    site: 1,
    deviceUid: e1Uid,
    from: '2026-12-20',
    to: '2026-12-21',
    reason: 'ghar jaana hai',
    status: 'pending',
    paid: false,
    createdAt: serverTimestamp(),
    decidedAt: null,
    ...over,
  });

  await denied(addDoc(collection(e1.db, 'leaves'), req({ status: 'approved' })), 'asking and granting in one go');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ paid: true })), 'marking own chhutti paid');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ deviceUid: e2Uid })), 'asking in another phone`s name');
  await denied(addDoc(collection(e2.db, 'leaves'), req()), 'asking for someone else');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ to: '2026-12-19' })), 'a range that ends before it starts');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ site: 5 })), 'a canteen that does not exist');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ reason: 'x'.repeat(201) })), 'an over-long reason');
  await denied(addDoc(collection(e1.db, 'leaves'), req({ from: '20-12-2026' })), 'a date that is not a date key');
  await denied(
    addDoc(collection(e1.db, 'leaves'), req({ createdAt: Timestamp.fromMillis(Date.now() - 86400000) })),
    "a request stamped with the phone's own time"
  );
  await denied(addDoc(collection(e1.db, 'leaves'), req({ extra: 1 })), 'unknown fields');

  const id = (await addDoc(collection(e1.db, 'leaves'), req())).id;
  // Staff whose canteen is not set yet can still ask.
  const noSite = await addDoc(collection(e1.db, 'leaves'), req({ site: null }));
  await deleteDoc(doc(admin.db, 'leaves', noSite.id));

  assert.equal((await getDocs(query(collection(e1.db, 'leaves'), where('deviceUid', '==', e1Uid)))).size, 1);
  await denied(getDocs(query(collection(e2.db, 'leaves'), where('deviceUid', '==', e1Uid))), "listing someone else's requests");
  await denied(getDoc(doc(e2.db, 'leaves', id)), "reading someone else's request");
  await denied(getDocs(collection(other.db, 'leaves')), 'a non-admin email user listing requests');

  // A phone may take its own request back while it is unanswered, and do nothing else to it.
  await denied(updateDoc(doc(e1.db, 'leaves', id), { status: 'approved', decidedAt: serverTimestamp() }), 'granting own chhutti');
  await denied(updateDoc(doc(e1.db, 'leaves', id), { reason: 'badal diya' }), 'changing a request already sent');
  await denied(
    updateDoc(doc(e2.db, 'leaves', id), { status: 'cancelled', decidedAt: serverTimestamp() }),
    "taking back someone else's request"
  );
  await updateDoc(doc(e1.db, 'leaves', id), { status: 'cancelled', decidedAt: serverTimestamp() });
  await denied(
    updateDoc(doc(e1.db, 'leaves', id), { status: 'cancelled', decidedAt: serverTimestamp() }),
    'taking back a request that is already settled'
  );

  // The admin's answer is the admin's alone, and the staff member can read it.
  const live = (await addDoc(collection(e1.db, 'leaves'), req({ from: '2026-12-25', to: '2026-12-25' }))).id;
  assert.equal((await getDocs(query(collection(admin.db, 'leaves'), where('status', '==', 'pending')))).size, 1);
  await updateDoc(doc(admin.db, 'leaves', live), { status: 'approved', paid: true, decidedAt: serverTimestamp() });
  assert.equal((await getDoc(doc(e1.db, 'leaves', live))).data().paid, true);
  await deleteDoc(doc(admin.db, 'leaves', live));
  await deleteDoc(doc(admin.db, 'leaves', id));
});

test('jaldi jaana: a phone asks only for itself, only for today, and only the admin answers', async () => {
  const id = `${emp1Id}_${date}`;
  const req = (over = {}) => ({
    empId: emp1Id,
    name: 'Rahul',
    site: 1,
    deviceUid: e1Uid,
    date,
    reason: 'tabiyat theek nahi hai',
    status: 'pending',
    createdAt: serverTimestamp(),
    decidedAt: null,
    ...over,
  });

  await denied(setDoc(doc(e1.db, 'earlyouts', id), req({ status: 'approved' })), 'asking and granting in one go');
  await denied(setDoc(doc(e1.db, 'earlyouts', id), req({ deviceUid: e2Uid })), "asking in another phone's name");
  await denied(setDoc(doc(e2.db, 'earlyouts', id), req()), 'asking for someone else');
  await denied(
    setDoc(doc(e1.db, 'earlyouts', `${emp1Id}_2020-01-01`), req({ date: '2020-01-01' })),
    'asking for another day'
  );
  await denied(setDoc(doc(e1.db, 'earlyouts', 'not-the-right-id'), req()), 'an id that is not {employee}_{date}');
  await denied(setDoc(doc(e1.db, 'earlyouts', id), req({ reason: '' })), 'no reason given');
  await denied(setDoc(doc(e1.db, 'earlyouts', id), req({ reason: 'x'.repeat(201) })), 'an over-long reason');
  await denied(setDoc(doc(e1.db, 'earlyouts', id), req({ extra: 1 })), 'unknown fields');

  // The app writes the first ask without looking first: reading a paper that is not there is
  // nobody's right, so this must go through on its own.
  await denied(getDoc(doc(e1.db, 'earlyouts', id)), 'reading a request that does not exist yet');
  await setDoc(doc(e1.db, 'earlyouts', id), req());
  assert.equal((await getDoc(doc(e1.db, 'earlyouts', id))).data().status, 'pending');
  await denied(
    updateDoc(doc(e1.db, 'earlyouts', id), { status: 'approved', decidedAt: serverTimestamp() }),
    'giving oneself permission'
  );
  await denied(updateDoc(doc(e1.db, 'earlyouts', id), { reason: 'kuch aur' }), 'changing a reason already sent');
  await denied(getDoc(doc(e2.db, 'earlyouts', id)), "reading someone else's request");
  await denied(
    updateDoc(doc(e2.db, 'earlyouts', id), { status: 'cancelled', decidedAt: serverTimestamp() }),
    "taking back someone else's request"
  );

  // Take it back, then ask again with a different reason.
  await updateDoc(doc(e1.db, 'earlyouts', id), { status: 'cancelled', decidedAt: serverTimestamp() });
  await updateDoc(doc(e1.db, 'earlyouts', id), {
    reason: 'bachche ko lene jaana hai',
    status: 'pending',
    createdAt: serverTimestamp(),
    decidedAt: null,
  });

  // The answer is the admin's alone, and the staff member can read it.
  assert.equal((await getDocs(query(collection(admin.db, 'earlyouts'), where('date', '==', date)))).size, 1);
  await updateDoc(doc(admin.db, 'earlyouts', id), { status: 'approved', decidedAt: serverTimestamp() });
  assert.equal((await getDoc(doc(e1.db, 'earlyouts', id))).data().status, 'approved');
  await denied(
    updateDoc(doc(e1.db, 'earlyouts', id), {
      reason: 'phir se',
      status: 'pending',
      createdAt: serverTimestamp(),
      decidedAt: null,
    }),
    "undoing the admin's yes"
  );
  await deleteDoc(doc(admin.db, 'earlyouts', id));
});

test('selfie: a phone saves only its own, only for today, and only the admin and that phone see it', async () => {
  const selfie = (over = {}) => ({
    empId: emp1Id,
    deviceUid: e1Uid,
    date,
    kind: 'in',
    img: 'abcd',
    at: serverTimestamp(),
    ...over,
  });
  const ref = (db, kind = 'in', d = date) => doc(db, 'selfies', `${emp1Id}_${d}_${kind}`);

  await denied(setDoc(ref(e2.db), selfie()), "saving a selfie in someone else's name");
  await denied(setDoc(ref(e1.db), selfie({ deviceUid: e2Uid })), 'a selfie stamped with another phone');
  await denied(setDoc(ref(e1.db, 'in', '2026-01-10'), selfie({ date: '2026-01-10' })), 'a selfie for another day');
  await denied(setDoc(ref(e1.db, 'lunch'), selfie({ kind: 'lunch' })), 'a kind of punch that does not exist');
  await denied(setDoc(ref(e1.db, 'out'), selfie()), 'a record whose name does not match what is in it');
  await denied(setDoc(ref(e1.db), selfie({ img: 'x'.repeat(150001) })), 'a photo that is too big');
  await denied(setDoc(ref(e1.db), selfie({ img: '' })), 'an empty photo');
  await denied(setDoc(ref(e1.db), selfie({ at: Timestamp.fromMillis(Date.now() - 86400000) })), "the phone's own time");
  await denied(setDoc(ref(e1.db), selfie({ extra: 1 })), 'unknown fields');

  await setDoc(ref(e1.db), selfie());
  await setDoc(ref(e1.db), selfie({ img: 'efgh' })); // taken again after a punch that did not go through
  await setDoc(ref(e1.db, 'out'), selfie({ kind: 'out' }));

  assert.equal((await getDoc(ref(admin.db))).data().img, 'efgh');
  assert.ok((await getDoc(ref(e1.db))).exists());
  await denied(getDoc(ref(e2.db)), "looking at someone else's selfie");
  await denied(getDocs(collection(e1.db, 'selfies')), 'staff listing selfies');
  await denied(deleteDoc(ref(e1.db)), 'staff deleting a selfie');
  assert.equal((await getDocs(collection(admin.db, 'selfies'))).size, 2);
});

test('tasks: the admin gives them, the phone they are for can only tick them off', async () => {
  const task = (over = {}) => ({
    empId: emp1Id,
    name: 'Rahul',
    site: 1,
    deviceUid: e1Uid,
    text: 'Freezer saaf karna',
    due: date,
    status: 'open',
    createdAt: serverTimestamp(),
    doneAt: null,
    ...over,
  });
  await denied(addDoc(collection(e1.db, 'tasks'), task()), 'staff giving themselves a task');
  const id = (await addDoc(collection(admin.db, 'tasks'), task())).id;
  const other2 = (await addDoc(collection(admin.db, 'tasks'), task({ deviceUid: e2Uid, name: 'Sonu' }))).id;

  assert.equal((await getDocs(query(collection(e1.db, 'tasks'), where('deviceUid', '==', e1Uid)))).size, 1);
  await denied(getDocs(collection(e1.db, 'tasks')), 'staff listing every task');
  await denied(getDoc(doc(e1.db, 'tasks', other2)), "reading someone else's task");

  await denied(updateDoc(doc(e1.db, 'tasks', id), { text: 'kuch aur' }), 'staff rewriting a task');
  await denied(updateDoc(doc(e2.db, 'tasks', id), { status: 'done', doneAt: serverTimestamp() }), "ticking off someone else's task");
  await denied(
    updateDoc(doc(e1.db, 'tasks', id), { status: 'done', doneAt: Timestamp.fromMillis(Date.now() - 86400000) }),
    "ticking off with the phone's own time"
  );
  await updateDoc(doc(e1.db, 'tasks', id), { status: 'done', doneAt: serverTimestamp() });
  await denied(updateDoc(doc(e1.db, 'tasks', id), { status: 'done', doneAt: serverTimestamp() }), 'ticking off twice');
  await denied(deleteDoc(doc(e1.db, 'tasks', id)), 'staff deleting a task');
  await deleteDoc(doc(admin.db, 'tasks', other2));
});

test('live location: the phone on duty may report where it is, as numbers', async () => {
  const ref = doc(e1.db, 'attendance', `${emp1Id}_${date}`);
  const snap = await getDoc(doc(admin.db, 'attendance', `${emp1Id}_${date}`));
  const outs = snap.data().outs;
  await updateDoc(ref, { outs, lastSeenAt: Date.now(), lastLat: 28.61, lastLng: 77.2 });
  await denied(updateDoc(ref, { outs, lastLat: 'yahan' }), 'a position that is not a number');
});

test('admin can correct any day and move an employee to a new phone', async () => {
  await updateDoc(doc(admin.db, 'attendance', `${emp1Id}_${date}`), { adminStatus: 'half', note: 'jaldi gaya' });
  await setDoc(doc(admin.db, 'attendance', `${emp1Id}_2026-01-10`), dayRecord(emp1Id, '2026-01-10', { inAt: null, adminStatus: 'leave' }));

  // Employee 1 gets a new phone (employee-2's sign-in) and applies again from it.
  const dup = (await addDoc(collection(e2.db, 'employees'), application(e2Uid, { name: 'Rahul new phone' }))).id;
  const batch = writeBatch(admin.db);
  batch.update(doc(admin.db, 'employees', emp1Id), { deviceUid: e2Uid, deviceName: 'New phone', status: 'approved' });
  batch.delete(doc(admin.db, 'employees', dup));
  await batch.commit();

  // The new phone now owns the record and its history; the old phone has lost it.
  assert.ok((await getDoc(doc(e2.db, 'attendance', `${emp1Id}_${date}`))).exists());
  assert.ok((await getDoc(doc(e2.db, 'payroll', `${emp1Id}_${date.slice(0, 7)}`))).exists());
  await denied(getDoc(doc(e1.db, 'payroll', `${emp1Id}_${date.slice(0, 7)}`)), 'old phone reading payroll after the move');
  await denied(getDoc(doc(e1.db, 'attendance', `${emp1Id}_${date}`)), 'old phone reading after the move');
  await denied(updateDoc(doc(e1.db, 'attendance', `${emp1Id}_${date}`), { lastSeenAt: Date.now() }), 'old phone writing after the move');
});

test('a disabled employee can no longer punch', async () => {
  await updateDoc(doc(admin.db, 'employees', emp1Id), { status: 'disabled' });
  await denied(updateDoc(doc(e2.db, 'attendance', `${emp1Id}_${date}`), { lastSeenAt: Date.now() }), 'disabled employee writing');
  await denied(updateDoc(doc(e2.db, 'employees', emp1Id), { upiId: 'a@b', upiName: '', upiUpdatedAt: serverTimestamp() }), 'disabled employee changing UPI');
  await denied(getDoc(doc(e2.db, 'payroll', `${emp1Id}_${date.slice(0, 7)}`)), 'disabled employee reading payroll');
});

test('cleanup', async () => {
  await Promise.all([admin, other, e1, e2].map((c) => deleteApp(c.app)));
});
