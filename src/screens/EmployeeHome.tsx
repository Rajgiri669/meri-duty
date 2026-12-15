import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Linking, Platform, Text, useWindowDimensions, View } from 'react-native';

import {
  askEarlyOut,
  cancelEarlyOut,
  errorText,
  finishTask,
  getMyMonth,
  getMyPayroll,
  punchIn,
  punchOut,
  saveSelfie,
  setMyUpi,
  watchMyDay,
  watchMyEarlyOuts,
  watchMyTasks,
  watchSettings,
} from '../data/api';
import {
  dayByDayPay,
  isLate,
  isOutNow,
  monthSummary,
  outsideMs,
  shiftOf,
} from '../lib/attendance';
import type { MonthSummary } from '../lib/attendance';
import { canPunchOut, earlyStatusLabel, liveEarly, MAX_REASON } from '../lib/early';
import type { EarlyOut } from '../lib/early';
import { t, tIn } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import { advanceTotal, amountDue } from '../lib/payroll';
import { leaveLine, siteName, statusLabel } from '../lib/report';
import type { Task } from '../lib/task';
import { dayTimeline } from '../lib/timeline';
import {
  addDays,
  addMonths,
  dateKey,
  fmtCount,
  fmtDate,
  fmtDayMonth,
  fmtDur,
  fmtMoney,
  fmtMonth,
  fmtTime,
  MIN_MS,
  monthKey,
} from '../lib/time';
import type { DateKey } from '../lib/time';
import { punchCheck } from '../lib/tracker';
import { cafeZones, maskAccount } from '../lib/types';
import type { Attendance, Employee, Payroll, Settings } from '../lib/types';
import {
  askNotificationPermission,
  cancelPunchOutReminder,
  flushAdminOutbox,
  schedulePunchOutReminder,
  sendAdminPush,
} from '../push';
import { askAlwaysPermission, getFix, hasAlwaysPermission } from '../tracking/location';
import { ensureTracking, finishDuty, stopTracking } from '../tracking/task';
import { DialButton } from '../ui/Dial';
import type { DialState } from '../ui/Dial';
import {
  Btn,
  C,
  Card,
  Coin,
  confirm,
  F,
  Field,
  GoldLine,
  FloatingBarSpace,
  Gap,
  H2,
  Line,
  Loading,
  Notice,
  Pill,
  Row,
  Rule,
  Screen,
  Sheet,
  Stat,
  Tray,
  Txt,
} from '../ui/kit';
import type { Tone } from '../ui/kit';
import { LangSwitch } from '../ui/lang';
import { MonthGrid } from '../ui/MonthGrid';
import { SelfieSheet } from '../ui/SelfieSheet';
import { BAR_HEIGHT, TabBar } from '../ui/TabBar';
import type { TabItem } from '../ui/TabBar';
import { Rise, useTilt } from '../ui/motion';
import { UpiField, upiError } from '../ui/UpiField';
import { DayTimeline } from './admin/shared';
import { LeaveCard } from './LeaveAsk';
import { UpdateBar } from '../ui/UpdateBar';
import { PhoneReadyCard } from './PhoneReady';

type Msg = { tone: Tone; text: string; settings?: boolean; always?: boolean };

/** Only what a staff member needs: today's punch, their month, their leave and their pay. */
type EmpTab = 'home' | 'attendance' | 'leave' | 'salary';

// The staff member comes back to the section they left, like the admin does.
let lastTab: EmpTab = 'home';

/** Work the admin gave this person: what is still open, and what they finished today. */
function MyTasks({ tasks, today }: { tasks: Task[]; today: DateKey }) {
  const [busy, setBusy] = useState<string | null>(null);
  const list = tasks.filter((x) => (x.done ? x.due === today : x.due >= addDays(today, -7)));
  if (list.length === 0) return null;
  return (
    <Card>
      <H2>{t('Aapka kaam')}</H2>
      {list.map((task, i) => (
        <View key={task.id}>
          {i > 0 ? <Rule /> : null}
          <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }} gap={10}>
            <View style={{ flex: 1 }}>
              <Txt semi color={task.done ? C.muted : undefined}>
                {task.text}
              </Txt>
              <Txt small muted>
                {task.due === today ? t('Aaj') : task.due > today ? t('Kal') : fmtDayMonth(task.due)}
              </Txt>
            </View>
            {task.done ? (
              <Pill label={t('Ho gaya')} tone="good" />
            ) : (
              <Btn
                label={t('Ho gaya')}
                icon="check"
                kind="soft"
                small
                busy={busy === task.id}
                onPress={() => {
                  setBusy(task.id);
                  void finishTask(task.id)
                    .catch(() => {})
                    .finally(() => setBusy(null));
                }}
                testID={`my-task-${i}`}
              />
            )}
          </Row>
        </View>
      ))}
    </Card>
  );
}

function fixProblem(reason: 'permission' | 'services' | 'timeout'): Msg {
  if (reason === 'permission') {
    return {
      tone: 'bad',
      text: t("Location ki permission nahi mili. Settings mein jaakar is app ke liye Location 'Allow' karein."),
      settings: true,
    };
  }
  if (reason === 'services') {
    return { tone: 'bad', text: t('Phone ka Location (GPS) band hai. Use chalu karke dobara try karein.') };
  }
  return { tone: 'bad', text: t('Location nahi mil paayi. Khuli jagah par jaakar dobara try karein.') };
}

/** Where the staff member adds, changes or removes their own UPI address. */
function UpiSheet({ emp, onClose }: { emp: Employee; onClose: () => void }) {
  const [upiId, setUpiId] = useState(emp.upiId);
  const [upiName, setUpiName] = useState(emp.upiName);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(id: string, name: string) {
    setFailed(null);
    setBusy(true);
    try {
      await setMyUpi(emp.id, id, name);
      onClose();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  }

  function submit() {
    const clean = upiId.trim().toLowerCase();
    const problem = clean ? upiError(clean) : t('UPI ID likhein, ya apna QR scan karein.');
    setFieldError(problem);
    if (!problem) void save(clean, upiName);
  }

  return (
    <Sheet visible title={t('Apna payment QR / UPI')} onClose={onClose}>
      <Txt muted style={{ marginBottom: 14 }}>
        {t('Apne PhonePe, Google Pay ya Paytm ka QR yahan jodein. Admin isi par aapki salary bhejega. Ye sirf admin ko dikhta hai.')}
      </Txt>
      <UpiField
        upiId={upiId}
        onChange={(id, name) => {
          setUpiId(id);
          setUpiName(name);
          setFieldError(null);
        }}
        error={fieldError}
      />
      {failed ? <Notice tone="bad" text={failed} /> : null}
      <Btn label={t('Save karein')} onPress={submit} busy={busy} testID="upi-save" />
      {emp.upiId ? (
        <>
          <Gap />
          <Btn
            label={t('UPI hata dein')}
            kind="ghost"
            onPress={async () => {
              const yes = await confirm(
                t('UPI hata dein?'),
                t('Iske baad admin ko aapka UPI nahi dikhega. Salary bank ya cash se milegi.'),
                t('Haan, hata dein')
              );
              if (yes) await save('', '');
            }}
          />
        </>
      ) : null}
    </Sheet>
  );
}

/**
 * "Mujhe aaj jaldi jaana hai." The reason goes straight to the admin's phone; until the admin says
 * yes, the app does not punch anybody out before duty is over.
 */
function EarlyOutSheet({
  emp,
  today,
  reason: already,
  adminLang,
  onClose,
}: {
  emp: Employee;
  today: DateKey;
  reason: string;
  adminLang: Lang;
  onClose: () => void;
}) {
  const [reason, setReason] = useState(already);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function send() {
    if (reason.trim().length < 3) {
      setFailed(t('Kyun jaana hai, ye chhota sa likh dein. Admin ko yahi dikhega.'));
      return;
    }
    setBusy(true);
    setFailed(null);
    try {
      const at = Date.now();
      await askEarlyOut(emp, today, reason);
      void sendAdminPush(
        [
          {
            title: tIn(adminLang, '{name} ko aaj jaldi jaana hai', { name: emp.name }),
            body: reason.trim().slice(0, 120),
            at,
          },
        ],
        true
      ).catch(() => {});
      onClose();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={t('Jaldi jaane ki ijazat')} subtitle={t('Admin ke phone par abhi pahunch jayegi')} onClose={onClose}>
      <Card>
        <Txt small muted style={{ marginBottom: 12 }}>
          {t('Duty poori hone se pehle jaana ho to admin ki ijazat chahiye. Ijazat milte hi Punch Out ka button chalu ho jayega.')}
        </Txt>
        <Field
          label={t('Kyun jaana hai?')}
          value={reason}
          onChangeText={setReason}
          placeholder={t('Jaise: tabiyat theek nahi hai')}
          autoCapitalize="sentences"
          maxLength={MAX_REASON}
          testID="early-reason"
        />
        {failed ? <Notice tone="bad" text={failed} /> : null}
        <Btn label={t('Admin ko bhejein')} onPress={() => void send()} busy={busy} testID="early-send" />
      </Card>
    </Sheet>
  );
}

/** This month in plain money: har din kitna bana, aur ab tak kitna. */
function DayMoney({ summary, settings, today }: { summary: MonthSummary; settings: Settings; today: DateKey }) {
  const rows = dayByDayPay(summary, settings);
  if (rows.length === 0) {
    return (
      <Card>
        <H2>{t('Roz ka hisaab')}</H2>
        <Txt muted>{t('Is mahine abhi koi din poora nahi hua.')}</Txt>
      </Card>
    );
  }
  const shown = [...rows].reverse();
  return (
    <Card>
      <H2>{t('Roz ka hisaab')}</H2>
      <Txt small muted style={{ marginBottom: 10 }}>
        {t('Ek din ka {amount}. Neeche har din ka hisaab hai.', { amount: fmtMoney(summary.dayRate) })}
      </Txt>
      {shown.map((d, i) => (
        <Rise key={d.date} delay={Math.min(i, 8) * 45}>
          {i > 0 ? <Rule /> : null}
          <Row style={{ justifyContent: 'space-between', paddingVertical: 9 }} gap={10}>
            <View style={{ flex: 1 }}>
              <Txt semi>{d.date === today ? t('Aaj, {date}', { date: fmtDayMonth(d.date) }) : fmtDayMonth(d.date)}</Txt>
              <Txt small muted>
                {d.free ? t('{status} (free chhutti)', { status: statusLabel(d.status) }) : statusLabel(d.status)}
              </Txt>
            </View>
            <Coin amount={d.amount} text={fmtMoney(d.amount)} tone={d.amount > 0 ? 'good' : 'bad'} />
          </Row>
        </Rise>
      ))}
      <GoldLine label={t('Ab tak bana')} value={fmtMoney(rows[rows.length - 1].total)} testID="ab-tak-bana" />
    </Card>
  );
}

/** The approved staff member's one screen: punch IN / OUT, today's status and this month's tally. */
export function EmployeeHome({ emp }: { emp: Employee }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [now, setNow] = useState(Date.now());
  const today = dateKey(now);
  const month = monthKey(now);
  const [att, setAtt] = useState<Attendance | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [trackProblem, setTrackProblem] = useState(false);
  const [monthData, setMonthData] = useState<Record<string, Attendance> | null>(null);
  const [pay, setPay] = useState<Payroll | null>(null);
  const [lastPay, setLastPay] = useState<Payroll | null>(null);
  const [upiOpen, setUpiOpen] = useState(false);
  const [tab, setTabState] = useState<EmpTab>(lastTab);
  const setTab = useCallback((next: EmpTab) => {
    lastTab = next;
    setTabState(next);
  }, []);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [earlyList, setEarlyList] = useState<EarlyOut[]>([]);
  const [earlyOpen, setEarlyOpen] = useState(false);
  // The salary card keeps it simple: the one number, and the full working only if it is asked for.
  const [fullSum, setFullSum] = useState(false);
  const [typing, setTyping] = useState(false);
  // The selfie sheet is opened from the middle of a punch, which then waits here for the photo.
  const [selfieFor, setSelfieFor] = useState<'in' | 'out' | null>(null);
  const selfieWait = useRef<((img: string | null) => void) | null>(null);
  const tilt = useTilt();
  const { height: screenH } = useWindowDimensions();
  const attRef = useRef<Attendance | null | undefined>(undefined);
  attRef.current = att;

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => watchSettings(setSettings, () => setFailed(true)), [attempt]);

  useEffect(() => {
    setAtt(undefined);
    return watchMyDay(emp.id, today, setAtt, () => setFailed(true));
  }, [emp.id, today, attempt]);

  // No tasks rules on an older database: then there is simply no task card.
  useEffect(() => watchMyTasks(emp.deviceUid, setTasks, () => setTasks([])), [emp.deviceUid, attempt]);

  // Same for "jaldi jaana hai": a database still on older rules simply shows no request.
  useEffect(() => watchMyEarlyOuts(setEarlyList, () => setEarlyList([])), [emp.id, attempt]);

  // The floating bar would sit on top of the keyboard and hide what is being typed.
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const loadMonth = useCallback(() => {
    const m = monthKey(Date.now());
    getMyMonth(emp.id, m, Date.now())
      .then(setMonthData)
      .catch(() => {});
    // Advance and "salary mil gayi" are the admin's notes; with no record, or an older database, show nothing.
    getMyPayroll(emp.id, m)
      .then(setPay)
      .catch(() => setPay(null));
    getMyPayroll(emp.id, addMonths(m, -1))
      .then(setLastPay)
      .catch(() => setLastPay(null));
  }, [emp.id]);
  useEffect(loadMonth, [loadMonth, today]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    // Alerts that had no internet when they happened go out as soon as the app is opened again.
    void flushAdminOutbox().catch(() => {});
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      setNow(Date.now());
      void flushAdminOutbox().catch(() => {});
      // Meanwhile the admin may have changed a day, written an advance or marked the salary paid.
      loadMonth();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [loadMonth]);

  const onDuty = !!att && att.inAt != null && att.outAt == null;
  const sites = settings ? cafeZones(settings) : [];
  const zones = sites.map((s) => s.zone);
  const hasZone = zones.length > 0;
  const zoneKey = zones.map((z) => `${z.lat},${z.lng},${z.radius}`).join('|');
  const attLoaded = att !== undefined;
  const adminLang = settings?.adminLang ?? 'hinglish';

  // Keep zone tracking alive while on duty, and switch it off otherwise. Runs again whenever the
  // app comes back to the screen (`now` changes), which repairs tracking if Android had stopped it.
  useEffect(() => {
    if (!attLoaded || !settings) return;
    const a = attRef.current;
    if (onDuty && hasZone && a) {
      ensureTracking(emp, zones, a, adminLang)
        .then(() => setTrackProblem(false))
        .catch(() => setTrackProblem(true));
    } else if (!onDuty) {
      void stopTracking();
      setTrackProblem(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attLoaded, onDuty, zoneKey, emp.id, emp.name, adminLang, now]);

  /** The photo as text, '' where there is no camera to ask (a browser), null if the staff member backed out. */
  function takeSelfie(kind: 'in' | 'out'): Promise<string | null> {
    if (Platform.OS === 'web') return Promise.resolve('');
    return new Promise((resolve) => {
      selfieWait.current = resolve;
      setSelfieFor(kind);
    });
  }

  function endSelfie(img: string | null) {
    setSelfieFor(null);
    selfieWait.current?.(img);
    selfieWait.current = null;
  }

  async function punch(kind: 'in' | 'out') {
    if (!hasZone || !settings) {
      setMsg({ tone: 'bad', text: t('Admin ne abhi cafe ki location set nahi ki hai. Admin se kahein.') });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      // Duty cannot be watched on a phone that only gives location while the app is on screen, so
      // this is asked for before the punch, not after it, and IN does not happen without it.
      if (kind === 'in' && !(await hasAlwaysPermission())) {
        const allowed = await askAlwaysPermission().catch(() => false);
        if (!allowed) {
          setMsg({ tone: 'bad', text: t('Location "Hamesha allow" karein, tabhi Punch In hoga.'), always: true });
          return;
        }
      }
      const got = await getFix();
      if (!got.ok) {
        setMsg(fixProblem(got.reason));
        return;
      }
      const check = punchCheck(got.fix, zones);
      if (!check.ok) {
        if (check.reason === 'mock') {
          setMsg({ tone: 'bad', text: t('Phone mein nakli (fake) GPS chal raha hai. Use band karke dobara try karein.') });
        } else if (check.reason === 'vague') {
          setMsg({ tone: 'bad', text: t('GPS signal weak hai. Khuli jagah par jaakar dobara try karein.') });
        } else {
          setMsg({
            tone: 'bad',
            text: t('Aap cafe se {dist} meter door hain. Attendance sirf cafe ke andar lagti hai.', { dist: check.dist }),
          });
        }
        return;
      }
      const img = await takeSelfie(kind);
      if (img == null) {
        setMsg({ tone: 'bad', text: t('Selfie ke bina Punch nahi hota.') });
        return;
      }
      const at = Date.now();
      const time = fmtTime(at);
      if (kind === 'in') {
        const site = sites[check.index].site;
        const place = siteName(settings, site);
        await askNotificationPermission().catch(() => false);
        await punchIn(emp, dateKey(at), check.dist, at, site, { lat: got.fix.lat, lng: got.fix.lng });
        setMsg({ tone: 'good', text: place ? t('Punch In ho gaya: {time}, {place}', { time, place }) : t('Punch In ho gaya: {time}', { time }) });
        void sendAdminPush(
          [{ title: tIn(adminLang, '{name} aa gaye', { name: emp.name }), body: place ? `Punch In ${time}, ${place}` : `Punch In ${time}`, at }],
          true
        ).catch(() => {});
        void schedulePunchOutReminder(shiftOf(emp, settings).end, at).catch(() => {});
      } else {
        await finishDuty(at, async (w) => {
          await punchOut(emp, dateKey(at), check.dist, at, w);
          void sendAdminPush(
            [...(w?.alerts ?? []), { title: tIn(adminLang, '{name} chale gaye', { name: emp.name }), body: `Punch Out ${time}`, at }],
            true
          ).catch(() => {});
        });
        void cancelPunchOutReminder().catch(() => {});
        setMsg({ tone: 'good', text: t('Punch Out ho gaya: {time}', { time }) });
      }
      // After the punch, never before it: a photo that cannot be saved must not cost anyone their day.
      if (img) void saveSelfie(emp, dateKey(at), kind, img).catch(() => {});
      loadMonth();
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function askOut() {
    const gate = canPunchOut(settings ? shiftOf(emp, settings).end : '', Date.now(), myEarly);
    if (!gate.ok) {
      if (gate.why === 'ask') {
        setEarlyOpen(true);
        return;
      }
      setMsg(
        gate.why === 'waiting'
          ? { tone: 'warn', text: t('Admin ke jawab ka intezaar hai. Ijazat milte hi Punch Out ho jayega.') }
          : { tone: 'bad', text: t('Admin ne jaldi jaane se mana kar diya hai. Duty poori karein, ya dobara ijazat maangein.') }
      );
      return;
    }
    const yes = await confirm(
      t('Punch Out karein?'),
      t('Aaj ka kaam poora ho gaya? Punch Out ke baad aaj dobara Punch In nahi hota.'),
      t('Haan, Punch Out')
    );
    if (yes) await punch('out');
  }

  const firstName = emp.name.split(' ')[0];
  if (failed) {
    return (
      <Screen title={t('Namaste, {name}', { name: firstName })}>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karke dobara try karein.')} />
        <Btn
          label={t('Dobara try karein')}
          onPress={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        />
      </Screen>
    );
  }
  if (!settings || att === undefined) return <Loading text={t('Khul raha hai...')} />;

  const summary: MonthSummary | null = monthData
    ? monthSummary(emp, month, att ? { ...monthData, [today]: att } : monthData, settings, now)
    : null;
  const outMin = att ? Math.round(outsideMs(att, now) / MIN_MS) : 0;
  const outNow = isOutNow(att);
  // Going home before duty is over needs the admin's yes; after it, nobody is asked anything.
  const myEarly = liveEarly(earlyList, today);
  const outGate = canPunchOut(shiftOf(emp, settings).end, now, myEarly);
  const done = !!att && att.inAt != null && att.outAt != null;
  const dial: DialState = onDuty ? 'full' : done ? 'done' : 'empty';
  const advance = advanceTotal(pay);
  const leaveLeft = summary ? Math.max(0, settings.paidLeavePerMonth - summary.leaveUsed) : 0;
  const lastMonth = addMonths(month, -1);

  const dialLabel = onDuty
    ? outGate.ok
      ? t('Punch Out')
      : !outGate.ok && outGate.why === 'waiting'
        ? t('Jawab ka intezaar')
        : t('Ijazat lein')
    : done
      ? att?.outAt != null && att.inAt != null
        ? fmtDur((att.outAt - att.inAt) / MIN_MS)
        : t('Ho gaya')
      : t('Punch In');

  const bar: TabItem<EmpTab>[] = [
    { key: 'home', label: t('Home'), icon: 'duty' },
    { key: 'attendance', label: t('Attendance'), icon: 'calendar' },
    { key: 'leave', label: t('Chhutti'), icon: 'leaf' },
    { key: 'salary', label: t('Salary'), icon: 'wallet' },
  ];
  const due = summary ? (pay?.paid ? pay.paid.amount : amountDue(summary.net, pay)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.milk }}>
      <FloatingBarSpace.Provider value={typing ? 0 : BAR_HEIGHT + 22}>
        {tab === 'home' ? (
          <Screen
            title={t('Namaste, {name}', { name: firstName })}
            subtitle={fmtDate(today)}
            hero={
              <View style={{ alignItems: 'center', paddingTop: 2 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 19, lineHeight: 28, color: C.cream, textAlign: 'center' }}>
                  {onDuty ? t('Duty chalu hai') : done ? t('Aaj ka kaam poora') : t('Aaj ki attendance abhi nahi lagi')}
                </Text>
                {onDuty ? (
                  <Row gap={6} wrap style={{ justifyContent: 'center', marginTop: 4 }}>
                    {isLate(att, settings, emp) ? <Pill label={t('Late')} tone="warn" /> : null}
                    {outNow ? <Pill label={t('Zone ke bahar')} tone="bad" /> : <Pill label={t('Zone ke andar')} tone="good" />}
                    {siteName(settings, att?.site) ? <Pill label={siteName(settings, att?.site)} tone="kesar" /> : null}
                  </Row>
                ) : null}
                <DialButton
                  state={dial}
                  label={dialLabel}
                  onPress={onDuty ? () => void askOut() : done ? undefined : () => void punch('in')}
                  busy={busy}
                  testID={onDuty ? 'punch-out' : done ? undefined : 'punch-in'}
                  size={Math.max(190, Math.min(250, Math.round(screenH * 0.31)))}
                  tilt={tilt}
                />
                {msg ? (
                  <View style={{ alignSelf: 'stretch', marginTop: 14 }}>
                    <Notice tone={msg.tone} text={msg.text} />
                    {msg.settings && Platform.OS !== 'web' ? (
                      <Btn label={t('Settings kholein')} onPress={() => void Linking.openSettings()} kind="outline" />
                    ) : null}
                    {msg.always && Platform.OS !== 'web' ? (
                      <Btn label={t('Location hamesha allow karein')} onPress={() => void askAlwaysPermission()} kind="outline" />
                    ) : null}
                  </View>
                ) : (
                  <Text
                    style={{
                      fontFamily: F.reg,
                      fontSize: 14,
                      lineHeight: 21,
                      color: C.creamMuted,
                      textAlign: 'center',
                      marginTop: 12,
                      maxWidth: 320,
                    }}
                  >
                    {onDuty
                      ? outGate.ok
                        ? t('Jaate samay cafe ke andar hi Punch Out karein. Duty ke time zone se bahar jaane par admin ko pata chal jata hai.')
                        : outGate.why === 'waiting'
                          ? t('Admin ke jawab ka intezaar hai. Ijazat milte hi Punch Out ho jayega.')
                          : outGate.why === 'refused'
                            ? t('Admin ne jaldi jaane se mana kar diya hai. Duty poori karein, ya dobara ijazat maangein.')
                            : t('Duty {end} baje tak hai. Pehle jaana ho to Punch Out dabakar admin se ijazat maangein.', {
                                end: shiftOf(emp, settings).end,
                              })
                      : done
                        ? t('Kal phir milte hain.')
                        : t('Cafe ke andar aakar Punch In dabayein.')}
                  </Text>
                )}
                {att && att.outs.length > 0 ? (
                  <Text style={{ fontFamily: F.reg, fontSize: 14, lineHeight: 21, color: C.creamMuted, textAlign: 'center', marginTop: 4 }}>
                    {t('Aaj zone se bahar: {count} baar, {dur}', { count: att.outs.length, dur: fmtDur(outMin) })}
                  </Text>
                ) : null}
              </View>
            }
            tray={
              <Tray>
                <Stat small value={att?.inAt != null ? fmtTime(att.inAt) : '--'} label="Punch In" />
                <Stat small value={att?.outAt != null ? fmtTime(att.outAt) : '--'} label="Punch Out" />
                <Stat
                  small
                  value={att && att.outs.length > 0 ? fmtDur(outMin) : '0'}
                  label={t('Zone se bahar')}
                  tone={outNow ? 'bad' : undefined}
                />
              </Tray>
            }
          >
            {!hasZone ? (
              <Notice tone="warn" text={t('Admin ne abhi cafe ki location set nahi ki hai. Tab tak attendance nahi lag sakti.')} />
            ) : null}
            {att?.adminStatus ? (
              <Notice tone="info" text={t('Admin ne aaj ka din "{status}" likha hai.', { status: statusLabel(att.adminStatus) })} />
            ) : null}

            <UpdateBar settings={settings} />

            <PhoneReadyCard />

            {onDuty && trackProblem ? (
              <>
                <Notice
                  tone="warn"
                  text={t("Zone check chalu nahi ho paaya. Location ki permission 'Allow' karein aur phone ka GPS chalu rakhein, phir app dobara kholein.")}
                />
                {Platform.OS !== 'web' ? (
                  <>
                    <Btn label={t('Settings kholein')} onPress={() => void Linking.openSettings()} kind="outline" />
                    <Gap />
                  </>
                ) : null}
              </>
            ) : null}

            {myEarly ? (
              <Card tone={myEarly.status === 'approved' ? 'good' : myEarly.status === 'pending' ? 'warn' : 'bad'}>
                <H2>{t('Jaldi jaane ki request')}</H2>
                <Line label={t('Kaaran')} value={myEarly.reason} />
                <Line label={t('Jawab')} value={earlyStatusLabel(myEarly.status)} />
                {myEarly.status === 'approved' ? (
                  <Notice tone="good" text={t('Ijazat mil gayi. Ab cafe ke andar se Punch Out kar sakte hain.')} />
                ) : myEarly.status === 'pending' ? (
                  <>
                    <Notice text={t('Admin ke jawab ka intezaar hai.')} />
                    <Btn
                      label={t('Request wapas le lein')}
                      kind="ghost"
                      small
                      onPress={() => void cancelEarlyOut(myEarly.id).catch(() => {})}
                      testID="early-cancel"
                    />
                  </>
                ) : (
                  <>
                    <Notice tone="bad" text={t('Admin ne mana kar diya hai.')} />
                    <Btn
                      label={t('Dobara ijazat maangein')}
                      kind="outline"
                      small
                      onPress={() => setEarlyOpen(true)}
                      testID="early-again"
                    />
                  </>
                )}
              </Card>
            ) : null}

            <MyTasks tasks={tasks} today={today} />

            <Card>
              <H2>{t('Bhasha')}</H2>
              <LangSwitch style={{ marginBottom: 0 }} />
            </Card>

            {Platform.OS === 'android' ? (
              <Notice
                tone="muted"
                text={t('Dhyan dein: app ko recent wali list se hata dein to bhi duty chalti rahti hai, bas phone ka Location chalu rehna chahiye. App ko "force stop" na karein.')}
              />
            ) : null}

          </Screen>
        ) : tab === 'attendance' ? (
          <Screen
            title={t('Attendance')}
            subtitle={fmtMonth(month)}
            tray={
              <Tray>
                <Stat small value={summary ? fmtCount(summary.present + summary.half / 2) : '--'} label={t('Din aaye')} tone="good" />
                <Stat small value={summary ? String(summary.late) : '--'} label={t('Late')} tone={summary && summary.late > 0 ? 'warn' : undefined} />
                <Stat small value={summary ? fmtCount(summary.leaveUsed) : '--'} label={t('Chhutti')} />
              </Tray>
            }
          >
            <Card>
              <H2>{fmtMonth(month)}</H2>
              {summary ? <MonthGrid days={summary.days} today={today} /> : <Txt muted>{t('Hisaab aa raha hai...')}</Txt>}
            </Card>
            {dayTimeline(att).length > 0 ? (
              <Card>
                <DayTimeline att={att} now={now} />
              </Card>
            ) : null}
          </Screen>
        ) : tab === 'leave' ? (
          <Screen
            title={t('Chhutti')}
            subtitle={fmtMonth(month)}
            tray={
              <Tray>
                <Stat small value={summary ? fmtCount(leaveLeft) : '--'} label={t('Free bachi')} tone="good" />
                <Stat small value={summary ? fmtCount(summary.leaveUsed) : '--'} label={t('Li gayi')} />
                <Stat small value={summary ? fmtCount(summary.cutDays) : '--'} label={t('Paisa kata')} tone={summary && summary.cutDays > 0 ? 'bad' : undefined} />
              </Tray>
            }
          >
            <LeaveCard emp={emp} today={today} adminLang={adminLang} />
            {summary ? (
              <Txt small muted center>
                {leaveLine(summary) || t('Is mahine abhi koi chhutti nahi li.')}
              </Txt>
            ) : null}
          </Screen>
        ) : (
          <Screen
            title={t('Salary')}
            subtitle={fmtMonth(month)}
            tray={
              <Tray>
                <Stat small value={fmtMoney(emp.salary)} label={t('Salary')} />
                <Stat small value={fmtMoney(advance)} label={t('Advance')} tone={advance > 0 ? 'warn' : undefined} />
                <Stat small value={summary ? fmtMoney(due) : '--'} label={pay?.paid ? t('Mil gaya') : t('Milna baaki')} tone="good" />
              </Tray>
            }
          >
            <Card>
              <H2>{t('Is mahine ka hisaab')}</H2>
              {summary ? (
                <>
                  {fullSum && summary.mode === 'day' ? (
                    <>
                      <Line label={t('Ek din ka')} value={fmtMoney(summary.dayRate)} />
                      <Line label={t('Kitne din ki salary')} value={fmtCount(summary.paidDays)} />
                    </>
                  ) : fullSum ? (
                    <>
                      <Line label={t('Salary')} value={fmtMoney(emp.salary)} />
                      {summary.deduction > 0 ? (
                        <Line label={t('Chhutti ka kata')} value={`-${fmtMoney(summary.deduction)}`} color={C.bad} />
                      ) : null}
                    </>
                  ) : null}
                  {advance > 0 ? <Line label={t('Advance liya')} value={`-${fmtMoney(advance)}`} color={C.bad} /> : null}
                  <Line
                    strong
                    label={
                      pay?.paid
                        ? t('Mil gaya')
                        : advance > 0
                          ? summary.running
                            ? t('Abhi tak milna baaki')
                            : t('Milna baaki')
                          : summary.running
                            ? t('Abhi tak banta hai')
                            : t('Bana')
                    }
                    value={fmtMoney(pay?.paid ? pay.paid.amount : amountDue(summary.net, pay))}
                    color={C.good}
                  />
                  <Btn
                    label={fullSum ? t('Chhota karein') : t('Poora hisaab dekhein')}
                    onPress={() => setFullSum(!fullSum)}
                    kind="ghost"
                    small
                    testID="poora-hisaab"
                  />
                </>
              ) : (
                <Txt muted>{t('Hisaab aa raha hai...')}</Txt>
              )}
            </Card>

            {summary ? <DayMoney summary={summary} settings={settings} today={today} /> : null}

            {pay?.paid ? (
              <Notice
                tone="good"
                text={t('{month} ki salary {amount} mil gayi ({date}).', {
                  month: fmtMonth(month),
                  amount: fmtMoney(pay.paid.amount),
                  date: fmtDayMonth(dateKey(pay.paid.at)),
                })}
              />
            ) : null}
            {lastPay?.paid ? (
              <Notice
                tone="good"
                text={t('{month} ki salary {amount} mil gayi ({date}).', {
                  month: fmtMonth(lastMonth),
                  amount: fmtMoney(lastPay.paid.amount),
                  date: fmtDayMonth(dateKey(lastPay.paid.at)),
                })}
              />
            ) : null}

            <Card>
              <H2>{t('Salary kahan aayegi')}</H2>
              {emp.upiId ? (
                <Line label={t('UPI ID')} value={emp.upiId} />
              ) : (
                <Txt small muted style={{ marginBottom: 10 }}>
                  {t('Apna PhonePe / Google Pay / Paytm ka QR jod dein, to admin salary direct UPI se bhej sakta hai.')}
                </Txt>
              )}
              {emp.accountNumber ? (
                <Line label={emp.bankName || t('Bank')} value={`A/C ${maskAccount(emp.accountNumber)}`} />
              ) : null}
              {!emp.upiId && !emp.accountNumber ? null : <Gap h={8} />}
              <Btn
                label={emp.upiId ? t('Payment QR / UPI badlein') : t('Apna payment QR jodein')}
                icon="qr"
                kind={emp.upiId ? 'soft' : 'primary'}
                onPress={() => setUpiOpen(true)}
                testID="my-upi"
              />
              {emp.accountNumber ? null : (
                <Txt small muted style={{ marginTop: 8 }}>
                  {t('Bank account jodna ya badalna ho to admin se kahein.')}
                </Txt>
              )}
            </Card>

          </Screen>
        )}
      </FloatingBarSpace.Provider>
      {typing ? null : <TabBar tabs={bar} value={tab} onChange={setTab} />}
      {upiOpen ? <UpiSheet emp={emp} onClose={() => setUpiOpen(false)} /> : null}
      {earlyOpen ? (
        <EarlyOutSheet
          emp={emp}
          today={today}
          reason={myEarly?.reason ?? ''}
          adminLang={adminLang}
          onClose={() => setEarlyOpen(false)}
        />
      ) : null}
      {selfieFor ? (
        <SelfieSheet
          title={selfieFor === 'in' ? t('Punch In ki selfie') : t('Punch Out ki selfie')}
          onDone={endSelfie}
          onClose={() => endSelfie(null)}
        />
      ) : null}
    </View>
  );
}
