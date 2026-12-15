import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  adminAddEmployee,
  approveEmployee,
  deleteEmployee,
  errorText,
  getMyMonth,
  getMyPayroll,
  moveToNewPhone,
  updateEmployee,
} from '../../data/api';
import { monthSummary, shiftOf } from '../../lib/attendance';
import { advanceTotal } from '../../lib/payroll';
import { leaveLineText, leaveStatusLabel } from '../../lib/leave';
import type { LeaveRequest } from '../../lib/leave';
import { t } from '../../lib/i18n';
import {
  dateKey,
  fmtCount,
  fmtDayMonth,
  fmtDur,
  fmtMoney,
  fmtMonth,
  keyToDMY,
  monthKey,
} from '../../lib/time';
import type { DateKey } from '../../lib/time';
import type { Attendance, Employee, Settings } from '../../lib/types';
import { siteName } from '../../lib/report';
import { upiPayUrl } from '../../lib/upi';
import {
  Btn,
  Card,
  confirm,
  Empty,
  Gap,
  H2,
  Initial,
  Line,
  ListRow,
  Notice,
  notify,
  Pill,
  Row,
  Rule,
  Screen,
  Sheet,
  Txt,
} from '../../ui/kit';
import { QrCode } from '../../ui/QrCode';
import { EmployeeForm, jobLabel } from '../EmployeeForm';
import { copyText, shareText, SiteSwitch, viewSite } from './shared';
import type { SiteView } from './shared';

function Details({ e, settings }: { e: Employee; settings: Settings }) {
  return (
    <>
      <Line small label={t('Canteen')} value={siteName(settings, e.site) || t('Nahi chuni')} />
      <Line small label={t('Mobile')} value={e.phone || t('Nahi diya')} />
      <Line small label={t('Kaam')} value={jobLabel(e.job)} />
      <Line small label={t('Salary')} value={t('{amount} / mahina', { amount: fmtMoney(e.salary) })} />
      <Line small label={t('Kaam shuru')} value={keyToDMY(e.joinDate)} />
      <Line small label={t('UPI ID')} value={e.upiId || t('Nahi diya')} />
      {e.accountNumber ? (
        <>
          <Line small label={t('Bank')} value={e.bankName} />
          <Line small label="A/C" value={e.accountNumber} />
          <Line small label="IFSC" value={e.ifsc} />
        </>
      ) : (
        <Line small label={t('Bank')} value={t('Nahi diya')} />
      )}
      <Line small label={t('Phone')} value={e.deviceUid ? e.deviceName || t('Juda hua hai') : t('Bina phone (admin lagata hai)')} />
    </>
  );
}

/**
 * This month at a glance for one person: the days, the lateness, the time spent outside the zone and
 * what the salary comes to. Read from the same month's sheet Payroll uses, so the figures match.
 */
function ThisMonth({ e, settings }: { e: Employee; settings: Settings }) {
  // Each answer carries the name it was asked for, so switching to another person shows that
  // person's figures or nothing at all, never the last one's.
  const [loaded, setLoaded] = useState<{ id: string; byDate?: Record<DateKey, Attendance | undefined>; failed?: true } | null>(null);
  const [money, setMoney] = useState<{ id: string; adv: number; paid: number | null } | null>(null);
  const [now] = useState(() => Date.now());
  const month = monthKey(now);

  useEffect(() => {
    let alive = true;
    void getMyMonth(e.id, month, now)
      .then((m) => alive && setLoaded({ id: e.id, byDate: m }))
      .catch(() => alive && setLoaded({ id: e.id, failed: true }));
    void getMyPayroll(e.id, month)
      .then((p) => alive && setMoney({ id: e.id, adv: advanceTotal(p), paid: p?.paid ? p.paid.amount : null }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [e.id, month, now]);

  const mine = loaded?.id === e.id ? loaded : null;
  const failed = mine?.failed === true;
  const adv = money?.id === e.id ? money.adv : 0;
  const paid = money?.id === e.id ? money.paid : null;
  const hours = shiftOf(e, settings);
  const s = mine?.byDate ? monthSummary(e, month, mine.byDate, settings, now) : null;

  return (
    <Card>
      <H2>{t('{month} ka hisaab', { month: fmtMonth(month) })}</H2>
      <Line small label={t('Duty ka time')} value={t('{start} se {end}', { start: hours.start, end: hours.end })} />
      {failed ? (
        <Notice tone="bad" text={t('Is mahine ka hisaab nahi aa paaya. Internet check karein.')} />
      ) : !s ? (
        <Txt muted>{t('Hisaab ho raha hai...')}</Txt>
      ) : (
        <>
          <Line small label={t('Din aaye')} value={fmtCount(s.present)} />
          {s.half > 0 ? <Line small label={t('Half day')} value={fmtCount(s.half)} /> : null}
          <Line small label={t('Nahi aaye')} value={fmtCount(s.absent)} />
          {s.leave > 0 ? <Line small label={t('Paid chhutti')} value={fmtCount(s.leave)} /> : null}
          {s.off + s.holiday > 0 ? <Line small label={t('Chhutti ke din')} value={fmtCount(s.off + s.holiday)} /> : null}
          <Line small label={t('Late')} value={t('{n} din', { n: s.late })} />
          <Line small label={t('Zone se bahar')} value={s.outsideMin > 0 ? fmtDur(s.outsideMin) : t('Kabhi nahi')} />
          <Rule style={{ marginVertical: 8 }} />
          {s.mode === 'day' ? (
            <>
              <Line small label={t('Ek din ka')} value={fmtMoney(s.dayRate)} />
              <Line small label={t('Kitne din ki salary')} value={fmtCount(s.paidDays)} />
            </>
          ) : (
            <>
              <Line small label={t('Salary')} value={fmtMoney(e.salary)} />
              {s.deduction > 0 ? <Line small label={t('Chhutti ka kata')} value={`-${fmtMoney(s.deduction)}`} /> : null}
            </>
          )}
          {adv > 0 ? <Line small label={t('Advance diya')} value={`-${fmtMoney(adv)}`} /> : null}
          <Line
            label={paid != null ? t('Salary de di') : t('Dena baaki')}
            value={fmtMoney(paid != null ? paid : Math.max(0, Math.round(s.net) - Math.round(adv)))}
          />
          {s.running ? (
            <Txt small muted style={{ marginTop: 6 }}>
              {t('Mahina abhi chal raha hai, ye aaj tak ka hisaab hai.')}
            </Txt>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** Every chhutti this person asked for lately, with the reason and what was answered. */
function TheirLeaves({ e, leaves }: { e: Employee; leaves: LeaveRequest[] }) {
  const mine = leaves.filter((r) => r.empId === e.id);
  if (mine.length === 0) return null;
  return (
    <Card>
      <H2>{t('Inki chhuttiyan')}</H2>
      {mine.map((r, i) => (
        <View key={r.id}>
          {i === 0 ? null : <Rule />}
          <View style={{ paddingVertical: 10 }}>
            <Row style={{ justifyContent: 'space-between', gap: 10 }}>
              <Txt semi style={{ flexShrink: 1 }}>
                {leaveLineText(r)}
              </Txt>
              <Pill label={leaveStatusLabel(r)} tone={r.status === 'approved' ? 'good' : r.status === 'rejected' ? 'bad' : 'muted'} />
            </Row>
            {r.reason ? <Txt small style={{ marginTop: 2 }}>{t('Wajah: {reason}', { reason: r.reason })}</Txt> : null}
            {r.createdAt ? (
              <Txt small muted style={{ marginTop: 2 }}>
                {t('Maangi {date}', { date: fmtDayMonth(dateKey(r.createdAt)) })}
              </Txt>
            ) : null}
          </View>
        </View>
      ))}
    </Card>
  );
}

async function run(action: () => Promise<void>) {
  try {
    await action();
  } catch (e) {
    notify(t('Nahi ho paaya'), errorText(e));
  }
}

/** Admin's staff list: new requests to approve, current staff to edit, and people switched off. */
export function AdminStaff({
  emps,
  leaves,
  settings,
  view,
  onView,
  onBack,
}: {
  emps: Employee[];
  /** Recent chhutti requests, so one person's own can be shown with their record. */
  leaves: LeaveRequest[];
  settings: Settings;
  view: SiteView;
  onView: (v: SiteView) => void;
  onBack: () => void;
}) {
  const [approving, setApproving] = useState<Employee | null>(null);
  const [viewing, setViewing] = useState<Employee | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);

  const pending = emps.filter((e) => e.status === 'pending');
  const approved = emps.filter((e) => e.status === 'approved');
  const off = emps.filter((e) => e.status === 'disabled' || e.status === 'rejected');
  // Keep the open sheet in step with live changes.
  const viewed = viewing ? emps.find((e) => e.id === viewing.id) ?? null : null;

  /** An approved employee with the same mobile number: this request is probably their new phone. */
  const sameperson = (req: Employee) => approved.find((e) => e.phone && e.phone === req.phone) ?? null;

  return (
    <Screen title={t('Staff')} subtitle={t('{n} log kaam par', { n: approved.length })} onBack={onBack}>
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <Gap h={14} />
      {pending.length > 0 ? (
        <>
          <H2>{t('Naye request ({n})', { n: pending.length })}</H2>
          {pending.map((req) => {
            const old = sameperson(req);
            return (
              <Card key={req.id} tone="kesar">
                <Txt bold style={{ marginBottom: 6, fontSize: 18 }}>
                  {req.name}
                </Txt>
                <Details e={req} settings={settings} />
                <Gap h={10} />
                {old ? (
                  <>
                    <Notice
                      tone="warn"
                      text={t('Is mobile number se {name} pehle se staff mein hain. Agar unhone naya phone liya hai ya app dobara dala hai, to neeche wala button dabayein; purana record naye phone par aa jayega.', { name: old.name })}
                    />
                    <Btn
                      label={t('Haan, ye {name} ka naya phone hai', { name: old.name })}
                      onPress={() => run(() => moveToNewPhone(old, req))}
                      testID="move-phone"
                    />
                    <Gap h={8} />
                  </>
                ) : null}
                <Row gap={8}>
                  <Btn label={t('Dekh kar approve karein')} onPress={() => setApproving(req)} kind="good" style={{ flex: 1 }} testID={`approve-${req.name}`} />
                  <Btn
                    label={t('Reject')}
                    onPress={async () => {
                      if (await confirm(t('Reject karein?'), t('{name} ki request reject kar di jayegi.', { name: req.name }))) {
                        await run(() => updateEmployee(req.id, { status: 'rejected' }));
                      }
                    }}
                    kind="outline"
                  />
                </Row>
              </Card>
            );
          })}
          <Gap h={4} />
        </>
      ) : null}

      <H2>{t('Staff ({n})', { n: approved.length })}</H2>
      {approved.length === 0 ? (
        <Empty
          text={t('Abhi koi staff nahi hai.\nStaff ke phone mein app dalein; wo "Main staff hoon" dabakar apni jaankari bhejenge, aur request yahan dikhegi.')}
        />
      ) : (
        <Card flush>
          {approved.map((e, i) => (
            <ListRow
              key={e.id}
              first={i === 0}
              label={e.name}
              testID={`staff-${e.name}`}
              onPress={() => {
                setViewing(e);
                setEditing(false);
              }}
            >
              <Row gap={12}>
                <Initial name={e.name} />
                <View style={{ flex: 1 }}>
                  <Txt semi numberOfLines={1}>
                    {e.name}
                  </Txt>
                  <Txt small muted numberOfLines={1}>
                    {[jobLabel(e.job), e.phone].filter(Boolean).join(', ')}
                  </Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Txt semi>{fmtMoney(e.salary)}</Txt>
                  {e.site == null ? (
                    <Pill label={t('Canteen chunein')} tone="warn" />
                  ) : view === 'all' ? (
                    <Pill label={siteName(settings, e.site)} tone="kesar" />
                  ) : !e.deviceUid ? (
                    <Pill label={t('Bina phone')} tone="muted" />
                  ) : e.upiId ? (
                    <Pill label="UPI" tone="good" />
                  ) : !e.accountNumber ? (
                    <Pill label={t('Cash')} tone="muted" />
                  ) : null}
                </View>
              </Row>
            </ListRow>
          ))}
        </Card>
      )}
      <Btn label={t('Bina phone wala staff jodein')} icon="userPlus" kind="soft" onPress={() => setAdding(true)} testID="add-staff" />

      {off.length > 0 ? (
        <>
          <Gap h={20} />
          <H2>{t('Band / reject kiye hue ({n})', { n: off.length })}</H2>
          {off.map((e) => (
            <Card key={e.id}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <Txt semi>{e.name}</Txt>
                <Pill label={e.status === 'disabled' ? t('Band') : t('Reject kiya')} tone="bad" />
              </Row>
              <Row gap={8}>
                <Btn label={t('Wapas chalu karein')} small kind="outline" onPress={() => run(() => updateEmployee(e.id, { status: 'approved' }))} style={{ flex: 1 }} />
                <Btn
                  label={t('Hamesha ke liye hatayein')}
                  small
                  kind="ghost"
                  onPress={async () => {
                    const yes = await confirm(
                      t('Hatayein?'),
                      t('{name} ka naam staff list se hamesha ke liye hat jayega aur wapas nahi aayega. Purani attendance bachi rahegi par report mein nahi dikhegi.', { name: e.name }),
                      t('Haan, hatayein')
                    );
                    if (yes) await run(() => deleteEmployee(e.id));
                  }}
                />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {approving ? (
        <Sheet visible title={t('Request approve karein')} subtitle={approving.name} onClose={() => setApproving(null)}>
          <Notice text={t('Details check kar lein, khaas kar salary, UPI aur bank account. Galat ho to yahin theek kar dein, phir approve karein.')} />
          <EmployeeForm
            byAdmin
            siteNames={settings.siteNames}
            initial={approving}
            submitLabel={t('Approve karein')}
            onSubmit={async (v) => {
              await approveEmployee(approving.id, v);
              setApproving(null);
            }}
          />
        </Sheet>
      ) : null}

      {adding ? (
        <Sheet visible title={t('Naya staff jodein')} onClose={() => setAdding(false)}>
          <Notice text={t('Ye un logon ke liye hai jinke paas apna smartphone nahi hai. Inki attendance aap "Attendance lagayein" se khud lagayenge. Jinke paas phone hai, wo apne phone se request bhejein.')} />
          <EmployeeForm
            byAdmin
            siteNames={settings.siteNames}
            initial={{ site: viewSite(view) }}
            submitLabel={t('Staff mein jodein')}
            onSubmit={async (v) => {
              await adminAddEmployee(v);
              setAdding(false);
            }}
          />
        </Sheet>
      ) : null}

      {viewed ? (
        <Sheet visible title={viewed.name} subtitle={jobLabel(viewed.job)} onClose={() => setViewing(null)}>
          {editing ? (
            <>
              <EmployeeForm
                byAdmin
                siteNames={settings.siteNames}
                initial={viewed}
                submitLabel={t('Save karein')}
                onSubmit={async (v) => {
                  await updateEmployee(viewed.id, v);
                  setEditing(false);
                }}
              />
              <Gap />
              <Btn label={t('Wapas')} onPress={() => setEditing(false)} kind="ghost" />
            </>
          ) : (
            <>
              <Card>
                <Details e={viewed} settings={settings} />
              </Card>
              <ThisMonth e={viewed} settings={settings} />
              <TheirLeaves e={viewed} leaves={leaves} />
              <Btn label={t('Details badlein')} icon="edit" onPress={() => setEditing(true)} testID="edit-emp" />
              <Gap />
              {viewed.upiId ? (
                <Card>
                  <H2>{t('Payment QR')}</H2>
                  <QrCode value={upiPayUrl({ upiId: viewed.upiId, name: viewed.upiName || viewed.name })} size={200} label={t('Payment QR')} />
                  <Txt center semi style={{ marginTop: 10 }}>
                    {viewed.upiId}
                  </Txt>
                  <Gap h={10} />
                  <Btn label={t('UPI ID copy karein')} icon="copy" kind="soft" small onPress={() => copyText(viewed.upiId)} testID="copy-upi" />
                  <Txt small muted style={{ marginTop: 8 }}>
                    {t('Salary dene ke liye "Report" tab mein mahine ki report kholein: wahan amount ke saath QR milega.')}
                  </Txt>
                </Card>
              ) : null}
              {viewed.accountNumber ? (
                <>
                  <Btn
                    label={t('Bank details bhejein / copy karein')}
                    kind="outline"
                    onPress={() =>
                      shareText(`${viewed.name}\n${viewed.bankName}\nA/C ${viewed.accountNumber}\nIFSC ${viewed.ifsc}`)
                    }
                  />
                  <Gap />
                </>
              ) : null}
              <Btn
                label={t('Is staff ko band karein')}
                kind="ghost"
                onPress={async () => {
                  const yes = await confirm(
                    t('Band karein?'),
                    t('{name} iske baad attendance nahi laga payenge. Baad mein wapas chalu kar sakte hain.', { name: viewed.name }),
                    t('Haan, band karein')
                  );
                  if (yes) {
                    await run(() => updateEmployee(viewed.id, { status: 'disabled' }));
                    setViewing(null);
                  }
                }}
              />
            </>
          )}
        </Sheet>
      ) : null}
    </Screen>
  );
}
