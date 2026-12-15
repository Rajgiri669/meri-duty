import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import {
  addAdvance,
  errorText,
  getMonth,
  removeAdvance,
  setSalaryPaid,
  watchDay,
  watchPayrollMonth,
} from '../../data/api';
import { buildDayRows, dayTotals, monthSummary } from '../../lib/attendance';
import type { DayRow, MonthSummary } from '../../lib/attendance';
import { t } from '../../lib/i18n';
import { advanceTotal, amountDue } from '../../lib/payroll';
import {
  dailyReportText,
  leaveLine,
  monthlyReportText,
  paymentListText,
  salarySlipText,
} from '../../lib/report';
import {
  addDays,
  addMonths,
  dateKey,
  fmtDate,
  fmtDateShort,
  fmtDayMonth,
  fmtDur,
  fmtCount,
  fmtMoney,
  fmtMonth,
  monthKey,
} from '../../lib/time';
import type { DateKey, MonthKey } from '../../lib/time';
import { cleanMobile } from '../../lib/types';
import type { Attendance, Employee, Payroll, PayVia, Settings } from '../../lib/types';
import { upiPayUrl } from '../../lib/upi';
import { Icon } from '../../ui/icons';
import {
  Btn,
  C,
  Card,
  Chips,
  confirm,
  Empty,
  Field,
  Gap,
  H2,
  Initial,
  Line,
  ListRow,
  Loading,
  Notice,
  notify,
  Pill,
  Row,
  Rule,
  Screen,
  Sheet,
  Stat,
  Stepper,
  Tray,
  Txt,
} from '../../ui/kit';
import { MonthGrid } from '../../ui/MonthGrid';
import { QrCode } from '../../ui/QrCode';
import {
  copyText,
  DayEditSheet,
  DayRowItem,
  MarkSheet,
  PeopleSheet,
  rowPlace,
  sendWhatsApp,
  shareText,
  SiteSwitch,
} from './shared';
import type { DayGroup, SiteView } from './shared';

/** The Report section: one day's attendance at a time, ready to send on WhatsApp. */
export function AdminReports({
  settings,
  emps,
  now,
  jumpToToday,
  view,
  onView,
  onBack,
}: {
  settings: Settings;
  emps: Employee[];
  now: number;
  /** Changes when the 10 pm reminder is tapped: show today's daily report and open WhatsApp with it. */
  jumpToToday: number;
  view: SiteView;
  onView: (v: SiteView) => void;
  onBack: () => void;
}) {
  const [date, setDate] = useState<DateKey>(dateKey(now));

  useEffect(() => {
    if (jumpToToday > 0) setDate(dateKey(Date.now()));
  }, [jumpToToday]);

  return (
    <Screen title={t('Report')} subtitle={t('Roz ki attendance')} onBack={onBack}>
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <Daily settings={settings} emps={emps} now={now} date={date} setDate={setDate} autoSend={jumpToToday} view={view} />
    </Screen>
  );
}

/** The Payroll section: a month's salary for everyone, advances, and paying it. */
export function AdminPayroll({
  settings,
  emps,
  now,
  view,
  onView,
}: {
  settings: Settings;
  emps: Employee[];
  now: number;
  view: SiteView;
  onView: (v: SiteView) => void;
}) {
  const [month, setMonth] = useState<MonthKey>(monthKey(now));
  return (
    <Screen title={t('Payroll')} subtitle={t('Mahine ka hisaab aur salary')}>
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <Monthly settings={settings} emps={emps} now={now} month={month} setMonth={setMonth} />
    </Screen>
  );
}

// The reminder tap that has already opened WhatsApp, so that a redraw does not open it twice.
let autoSent = 0;

function Daily({
  settings,
  emps,
  now,
  date,
  setDate,
  autoSend,
  view,
}: {
  settings: Settings;
  emps: Employee[];
  now: number;
  date: DateKey;
  setDate: (d: DateKey) => void;
  autoSend: number;
  view: SiteView;
}) {
  const today = dateKey(now);
  const [byEmp, setByEmp] = useState<Record<string, Attendance> | null>(null);
  const [loadedDate, setLoadedDate] = useState<DateKey | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<DayRow | null>(null);
  const [marking, setMarking] = useState(false);
  const [group, setGroup] = useState<DayGroup | null>(null);

  useEffect(() => {
    setByEmp(null);
    setLoadedDate(null);
    setFailed(false);
    return watchDay(
      date,
      (d) => {
        setByEmp(d);
        setLoadedDate(date);
      },
      () => setFailed(true)
    );
  }, [date]);

  const rows = byEmp ? buildDayRows(emps, byEmp, date, settings, now) : [];
  const tot = dayTotals(rows);
  const text = () => dailyReportText(date, rows, settings.canteenName, now, settings);

  // Tapping the night reminder lands here: as soon as today's records are in, hand the report to WhatsApp.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    if (autoSend <= autoSent || loadedDate !== date || date !== dateKey(Date.now())) return;
    autoSent = autoSend;
    if (rowsRef.current.length === 0) return;
    void sendWhatsApp(
      dailyReportText(date, rowsRef.current, settings.canteenName, Date.now(), settings),
      settings.reportWhatsApp
    );
  }, [autoSend, loadedDate, date, settings.canteenName, settings.reportWhatsApp]);

  return (
    <>
      <Stepper
        label={date === today ? t('Aaj, {date}', { date: fmtDateShort(date) }) : fmtDate(date)}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
        nextDisabled={date >= today}
      />
      {failed ? (
        <Notice tone="bad" text={t('Report nahi aa paayi. Internet check karein.')} />
      ) : !byEmp ? (
        <Loading text={t('Report aa rahi hai...')} />
      ) : rows.length === 0 ? (
        <Empty text={t('Is din koi staff nahi tha.')} />
      ) : (
        <>
          <Tray style={{ marginBottom: 14 }}>
            <Stat value={tot.present + tot.half} label={t('Aaye')} tone="good" onPress={() => setGroup('came')} testID="stat-came" />
            <Stat
              value={tot.absent + tot.waiting}
              label={t('Nahi aaye')}
              tone={tot.absent + tot.waiting > 0 ? 'bad' : undefined}
              onPress={() => setGroup('notIn')}
              testID="stat-notin"
            />
            <Stat
              value={tot.late}
              label={t('Late')}
              tone={tot.late > 0 ? 'warn' : undefined}
              onPress={() => setGroup('late')}
              testID="stat-late"
            />
            <Stat value={tot.leave + tot.off} label={t('Chhutti')} onPress={() => setGroup('leave')} testID="stat-leave" />
          </Tray>
          <Btn
            label={t('WhatsApp par bhejein')}
            icon="send"
            kind="good"
            onPress={() => void sendWhatsApp(text(), settings.reportWhatsApp)}
            testID="wa-daily"
          />
          <Gap h={8} />
          <Row gap={8} style={{ alignItems: 'stretch' }}>
            <Btn label={t('Attendance lagayein')} icon="edit" kind="soft" small style={{ flex: 1 }} onPress={() => setMarking(true)} testID="open-mark" />
            <Btn label={t('Kisi aur app se bhejein')} kind="soft" small style={{ flex: 1 }} onPress={() => void shareText(text())} testID="share-daily" />
          </Row>
          <Gap />
          <Card flush>
            {rows.map((r, i) => (
              <DayRowItem key={r.emp.id} row={r} now={now} first={i === 0} place={rowPlace(settings, view, r)} onPress={() => setEditing(r)} />
            ))}
          </Card>
        </>
      )}
      {group ? (
        <PeopleSheet
          settings={settings}
          view={view}
          rows={rows}
          group={group}
          now={now}
          onClose={() => setGroup(null)}
          onOpen={(r) => {
            setGroup(null);
            setEditing(r);
          }}
        />
      ) : null}
      {editing ? (
        <DayEditSheet emp={editing.emp} date={date} att={editing.att} settings={settings} onClose={() => setEditing(null)} />
      ) : null}
      {marking ? <MarkSheet date={date} rows={rows} onClose={() => setMarking(false)} /> : null}
    </>
  );
}

function payViaLabel(via: PayVia): string {
  return via === 'upi' ? 'UPI' : via === 'bank' ? t('Bank') : t('Cash');
}

function Monthly({
  settings,
  emps,
  now,
  month,
  setMonth,
}: {
  settings: Settings;
  emps: Employee[];
  now: number;
  month: MonthKey;
  setMonth: (m: MonthKey) => void;
}) {
  const thisMonth = monthKey(now);
  const [data, setData] = useState<Record<string, Record<DateKey, Attendance>> | null>(null);
  const [pays, setPays] = useState<Record<string, Payroll>>({});
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    getMonth(month)
      .then(setData)
      .catch(() => setFailed(true));
  }, [month]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  useEffect(() => {
    setPays({});
    // With a database not yet updated for advances, carry on without them.
    return watchPayrollMonth(month, setPays, () => setPays({}));
  }, [month]);

  const summaries: MonthSummary[] = data
    ? emps
        .filter((e) => e.status === 'approved' && e.joinDate <= `${month}-31`)
        .map((e) => monthSummary(e, month, data[e.id] ?? {}, settings, now))
        .sort((a, b) => a.emp.name.localeCompare(b.emp.name))
    : [];
  const total = summaries.reduce((sum, s) => sum + Math.round(s.net), 0);
  const cut = summaries.reduce((sum, s) => sum + Math.round(s.deduction), 0);
  const advance = summaries.reduce((sum, s) => sum + advanceTotal(pays[s.emp.id]), 0);
  const due = summaries.reduce((sum, s) => sum + (pays[s.emp.id]?.paid ? 0 : amountDue(s.net, pays[s.emp.id])), 0);
  const paidCount = summaries.filter((s) => pays[s.emp.id]?.paid).length;
  const open = openId ? summaries.find((s) => s.emp.id === openId) ?? null : null;

  return (
    <>
      <Stepper
        label={fmtMonth(month)}
        onPrev={() => setMonth(addMonths(month, -1))}
        onNext={() => setMonth(addMonths(month, 1))}
        nextDisabled={month >= thisMonth}
      />
      {failed ? (
        <>
          <Notice tone="bad" text={t('Report nahi aa paayi. Internet check karein.')} />
          <Btn label={t('Dobara try karein')} onPress={load} kind="outline" />
        </>
      ) : !data ? (
        <Loading text={t('Hisaab ho raha hai...')} />
      ) : summaries.length === 0 ? (
        <Empty text={t('Is mahine koi staff nahi tha.')} />
      ) : (
        <>
          {month === thisMonth ? (
            <Notice text={t('Mahina abhi chal raha hai. Ye aaj tak aaye dino ka hisaab hai; aage ke din jaise-jaise aayenge, judte jayenge.')} />
          ) : null}
          <Card>
            <Line label={t('Kul salary')} value={fmtMoney(total)} />
            {settings.payMode === 'day' ? null : (
              <Line label={t('Chhutti ka kata (is mein ghat chuka)')} value={fmtMoney(cut)} />
            )}
            {advance > 0 ? <Line label={t('Advance diya')} value={`-${fmtMoney(advance)}`} /> : null}
            {paidCount > 0 ? (
              <Line
                label={t('Salary de di')}
                value={t('{total} mein se {n} ko', { total: summaries.length, n: paidCount })}
                color={C.good}
              />
            ) : null}
            <Gap h={6} />
            <Rule />
            <Gap h={8} />
            <Line strong label={t('Dena baaki')} value={fmtMoney(due)} color={due > 0 ? C.ink : C.good} />
          </Card>
          <Row gap={8}>
            <Btn
              label={t('Salary report bhejein')}
              icon="send"
              kind="soft"
              small
              style={{ flex: 1 }}
              onPress={() => void sendWhatsApp(monthlyReportText(month, summaries, settings.canteenName, pays, settings), settings.reportWhatsApp)}
              testID="share-monthly"
            />
            <Btn
              label={t('Payment list')}
              icon="rupee"
              kind="soft"
              small
              style={{ flex: 1 }}
              onPress={() => void shareText(paymentListText(month, summaries, settings.canteenName, pays, settings))}
              testID="share-payments"
            />
          </Row>
          <Gap />
          <Txt small muted style={{ marginBottom: 8 }}>
            {t('Salary dene, advance likhne ya kisi din ko badalne ke liye naam par dabayein.')}
          </Txt>
          <Card flush>
            {summaries.map((s, i) => {
              const p = pays[s.emp.id];
              const adv = advanceTotal(p);
              return (
                <ListRow
                  key={s.emp.id}
                  first={i === 0}
                  onPress={() => setOpenId(s.emp.id)}
                  label={t('{name} ka mahina', { name: s.emp.name })}
                  testID={`month-${s.emp.name}`}
                >
                  <Row gap={12} style={{ alignItems: 'flex-start' }}>
                    <Initial name={s.emp.name} tone={p?.paid ? 'good' : 'info'} />
                    <View style={{ flex: 1 }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Txt semi numberOfLines={1} style={{ flex: 1 }}>
                          {s.emp.name}
                        </Txt>
                        <Txt bold color={p?.paid ? C.good : C.ink} style={{ fontSize: 18 }}>
                          {fmtMoney(p?.paid ? p.paid.amount : amountDue(s.net, p))}
                        </Txt>
                      </Row>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Txt small muted style={{ flex: 1 }}>
                          {t('Present {p}, half {h}, absent {a}', { p: s.present, h: s.half, a: s.absent })}
                        </Txt>
                        {p?.paid ? <Pill label={t('De di')} tone="good" /> : <Pill label={t('Baaki')} tone="kesar" />}
                      </Row>
                      {s.deduction > 0 ? (
                        <Txt small color={C.bad}>
                          {t('Kata {amount}', { amount: fmtMoney(s.deduction) })} ({leaveLine(s)})
                        </Txt>
                      ) : s.leaveUsed > 0 ? (
                        <Txt small muted>{leaveLine(s)}</Txt>
                      ) : null}
                      {adv > 0 ? <Txt small muted>{t('Advance {amount}', { amount: fmtMoney(adv) })}</Txt> : null}
                      {s.late > 0 || s.outsideMin > 0 ? (
                        <Txt small muted>
                          {t('Late {n} din, bahar kul {dur}', { n: s.late, dur: fmtDur(s.outsideMin) })}
                        </Txt>
                      ) : null}
                    </View>
                  </Row>
                </ListRow>
              );
            })}
          </Card>
        </>
      )}

      {open ? (
        <EmpMonthSheet
          s={open}
          pay={pays[open.emp.id] ?? null}
          settings={settings}
          now={now}
          onClose={() => setOpenId(null)}
          onDayChanged={load}
        />
      ) : null}
    </>
  );
}

/** One person's month: the salary bill, paying it, advances, and the calendar of days. */
function EmpMonthSheet({
  s,
  pay,
  settings,
  now,
  onClose,
  onDayChanged,
}: {
  s: MonthSummary;
  pay: Payroll | null;
  settings: Settings;
  now: number;
  onClose: () => void;
  onDayChanged: () => void;
}) {
  const emp = s.emp;
  const month = s.month;
  const adv = advanceTotal(pay);
  const due = amountDue(s.net, pay);
  const [via, setVia] = useState<PayVia>(emp.upiId ? 'upi' : emp.accountNumber ? 'bank' : 'cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [advAmount, setAdvAmount] = useState('');
  const [advNote, setAdvNote] = useState('');
  const [advBusy, setAdvBusy] = useState(false);
  const [advError, setAdvError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DayRow | null>(null);

  // The note inside the QR stays in plain English letters: some UPI apps refuse anything else.
  const payUrl = emp.upiId
    ? upiPayUrl({
        upiId: emp.upiId,
        name: emp.upiName || emp.name,
        amount: due,
        note: `Salary ${fmtMonth(month, 'hinglish')}`,
      })
    : '';

  async function markPaid() {
    setError(null);
    setBusy(true);
    try {
      await setSalaryPaid(emp.id, month, { amount: due, via });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function unmarkPaid() {
    const yes = await confirm(
      t('Ye mark hatayein?'),
      t('"Salary de di" ka mark hat jayega. Paisa wapas nahi aata; ye sirf likha hua badalta hai.'),
      t('Haan, hatayein')
    );
    if (!yes) return;
    try {
      await setSalaryPaid(emp.id, month, null);
    } catch (e) {
      notify(t('Nahi ho paaya'), errorText(e));
    }
  }

  async function saveAdvance() {
    setAdvError(null);
    const amount = Math.round(Number(advAmount.replace(/[, ]/g, '')));
    if (!advAmount.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      setAdvError(t('Advance ka amount rupaye mein likhein, jaise 500.'));
      return;
    }
    setAdvBusy(true);
    try {
      const today = dateKey(Date.now());
      await addAdvance(emp.id, month, {
        id: Date.now().toString(36),
        // An advance written into an older month is dated inside that month.
        date: monthKey(Date.now()) === month ? today : `${month}-01`,
        amount,
        note: advNote.trim().slice(0, 80),
      });
      setAdvAmount('');
      setAdvNote('');
    } catch (e) {
      setAdvError(errorText(e));
    } finally {
      setAdvBusy(false);
    }
  }

  return (
    <Sheet visible title={emp.name} subtitle={fmtMonth(month)} onClose={onClose}>
      <Card>
        {s.mode === 'day' ? (
          <>
            <Line label={t('Ek din ka')} value={fmtMoney(s.dayRate)} />
            <Line label={t('Kitne din ki salary')} value={fmtCount(s.paidDays)} />
          </>
        ) : (
          <>
            <Line label={t('Salary')} value={fmtMoney(emp.salary)} />
            <Line label={t('Ek din ka')} value={fmtMoney(s.dayRate)} />
            {s.deduction > 0 ? (
              <Line label={t('Chhutti ka kata')} value={`-${fmtMoney(s.deduction)}`} color={C.bad} />
            ) : null}
          </>
        )}
        <Line label={t('Bana')} value={fmtMoney(s.net)} />
        {adv > 0 ? <Line label={t('Advance diya')} value={`-${fmtMoney(adv)}`} color={C.bad} /> : null}
        <Gap h={6} />
        <Rule />
        <Gap h={8} />
        <Line
          strong
          label={pay?.paid ? t('Diya') : t('Dena baaki')}
          value={fmtMoney(pay?.paid ? pay.paid.amount : due)}
          color={C.good}
        />
        <Txt small muted style={{ marginTop: 6 }}>
          {leaveLine(s) || t('Is mahine koi chhutti nahi li.')}
        </Txt>
        {s.running ? (
          <Txt small muted>{t('Mahina abhi chal raha hai: sirf aaj tak ke din jude hain.')}</Txt>
        ) : null}
      </Card>

      {pay?.paid ? (
        <>
          <Notice
            tone="good"
            text={t('Salary de di: {amount}, {date}, {via}', {
              amount: fmtMoney(pay.paid.amount),
              date: fmtDayMonth(dateKey(pay.paid.at)),
              via: payViaLabel(pay.paid.via),
            })}
          />
          <Btn label={t('Galti se laga? Mark hatayein')} kind="ghost" small onPress={() => void unmarkPaid()} testID="unmark-paid" />
          <Gap />
        </>
      ) : (
        <Card>
          <H2>{t('Salary dein')}</H2>
          {emp.upiId ? (
            <>
              <QrCode value={payUrl} size={216} label={t('Payment QR')} />
              <Txt center semi style={{ marginTop: 10 }}>
                {emp.upiId}
              </Txt>
              <Txt center small muted>
                {t('{amount} ke liye QR', { amount: fmtMoney(due) })}
              </Txt>
              <Gap h={10} />
              {Platform.OS !== 'web' ? (
                <>
                  <Btn
                    label={t('UPI app kholein')}
                    icon="rupee"
                    onPress={() =>
                      void Linking.openURL(payUrl).catch(() =>
                        notify(t('UPI app nahi khula'), t('Is phone mein UPI app nahi mila. UPI ID copy karke apne payment app mein daalein.'))
                      )
                    }
                    testID="open-upi"
                  />
                  <Gap h={8} />
                </>
              ) : null}
              <Btn label={t('UPI ID copy karein')} icon="copy" kind="soft" onPress={() => void copyText(emp.upiId)} testID="copy-upi" />
              <Txt small muted style={{ marginTop: 8 }}>
                {t('Paisa aapke apne UPI app se jata hai, is app se nahi. Agar UPI app is tarah payment na le, to UPI ID copy karke usi app mein "UPI ID par bhejein" se bhejein, ya doosre phone se ye QR scan karein.')}
              </Txt>
              <Gap />
            </>
          ) : null}
          {emp.accountNumber ? (
            <>
              <Line small label={t('Bank')} value={emp.bankName} />
              <Line small label="A/C" value={emp.accountNumber} />
              <Line small label="IFSC" value={emp.ifsc} />
              <Gap h={6} />
              <Btn
                label={t('Bank details copy karein')}
                icon="copy"
                kind="soft"
                small
                onPress={() => void copyText(`${emp.name}\n${emp.bankName}\nA/C ${emp.accountNumber}\nIFSC ${emp.ifsc}`)}
              />
              <Gap />
            </>
          ) : null}
          {!emp.upiId && !emp.accountNumber ? (
            <Txt muted style={{ marginBottom: 12 }}>
              {t('Is staff ne UPI ya bank account nahi diya hai. Salary cash mein deni hogi.')}
            </Txt>
          ) : null}
          <Rule />
          <Gap />
          <Chips
            label={t('Paisa de diya? Kaise diya')}
            options={(['upi', 'bank', 'cash'] as PayVia[]).map((v) => ({ value: v, label: payViaLabel(v) }))}
            value={via}
            onChange={setVia}
          />
          {error ? <Notice tone="bad" text={error} /> : null}
          <Btn
            label={t('{amount} de diye, likh lein', { amount: fmtMoney(due) })}
            icon="check"
            kind="good"
            onPress={() => void markPaid()}
            busy={busy}
            testID="mark-paid"
          />
        </Card>
      )}

      <Card>
        <H2>{t('Advance')}</H2>
        {pay && pay.advances.length > 0 ? (
          <>
            {pay.advances.map((a) => (
              <Row key={a.id} style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <View style={{ flex: 1 }}>
                  <Txt semi>{fmtMoney(a.amount)}</Txt>
                  <Txt small muted>
                    {fmtDayMonth(a.date)}
                    {a.note ? `, ${a.note}` : ''}
                  </Txt>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Ye advance hatayein')}
                  hitSlop={10}
                  onPress={async () => {
                    const yes = await confirm(
                      t('Advance hatayein?'),
                      t('{amount} ka advance is mahine ke hisaab se hat jayega.', { amount: fmtMoney(a.amount) }),
                      t('Haan, hatayein')
                    );
                    if (yes) {
                      await removeAdvance(emp.id, month, a).catch((e) => notify(t('Nahi ho paaya'), errorText(e)));
                    }
                  }}
                  style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="close" color={C.muted} size={20} />
                </Pressable>
              </Row>
            ))}
            <Rule style={{ marginBottom: 12 }} />
          </>
        ) : (
          <Txt small muted style={{ marginBottom: 12 }}>
            {t('Mahine ke beech mein jo paisa pehle de diya ho, use yahan likhein. Wo salary mein se ghat jayega.')}
          </Txt>
        )}
        <Row gap={10} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field label={t('Amount (₹)')} value={advAmount} onChangeText={setAdvAmount} placeholder="500" keyboardType="number-pad" maxLength={7} testID="adv-amount" />
          </View>
          <View style={{ flex: 1.4 }}>
            <Field label={t('Note')} value={advNote} onChangeText={setAdvNote} placeholder={t('Jaise: dawai')} autoCapitalize="sentences" maxLength={80} testID="adv-note" />
          </View>
        </Row>
        {advError ? <Notice tone="bad" text={advError} /> : null}
        <Btn label={t('Advance likhein')} icon="plus" kind="soft" onPress={() => void saveAdvance()} busy={advBusy} testID="adv-save" />
      </Card>

      <Card>
        <H2>{t('Har din ka haal')}</H2>
        <Txt small muted style={{ marginBottom: 10 }}>
          {t('Kisi din ko badalne ke liye us par dabayein.')}
        </Txt>
        <MonthGrid days={s.days} today={dateKey(now)} onPressDay={setEditing} />
      </Card>

      <Btn
        label={t('Salary slip WhatsApp par bhejein')}
        icon="send"
        kind="outline"
        onPress={() => void sendWhatsApp(salarySlipText(s, pay, settings.canteenName), cleanMobile(emp.phone) ?? '')}
        testID="wa-slip"
      />

      {editing ? (
        <DayEditSheet
          emp={emp}
          date={editing.date}
          att={editing.att}
          settings={settings}
          onClose={() => {
            setEditing(null);
            onDayChanged();
          }}
        />
      ) : null}
    </Sheet>
  );
}
