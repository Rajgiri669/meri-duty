import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { decideEarlyOut, decideLeave, errorText, getMyMonth } from '../../data/api';
import { earlyStatusLabel } from '../../lib/early';
import type { EarlyOut } from '../../lib/early';
import { t } from '../../lib/i18n';
import { leaveCost, leaveCostText, leaveDates, leaveLineText, leaveStatusLabel } from '../../lib/leave';
import type { LeaveCost, LeaveRequest } from '../../lib/leave';
import { dateKey, fmtDayMonth, fmtTime } from '../../lib/time';
import { siteName } from '../../lib/report';
import type { Attendance, Employee, Settings } from '../../lib/types';
import type { DateKey, MonthKey } from '../../lib/time';
import { Btn, C, Card, Empty, Gap, H2, Notice, Pill, Row, Rule, Screen, Sheet, Stat, Tray, Txt } from '../../ui/kit';
import type { Tone } from '../../ui/kit';
import { SiteSwitch } from './shared';
import type { SiteView } from './shared';

/** One request, opened for an answer: who, when, why, and the three ways to answer. */
function DecideSheet({
  req,
  emp,
  settings,
  onClose,
}: {
  req: LeaveRequest;
  /** The staff record, for working out what the leave will cost. Missing for staff already removed. */
  emp: Employee | undefined;
  settings: Settings;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [cost, setCost] = useState<LeaveCost | null>(null);
  const place = siteName(settings, req.site);

  // What this will cost is read from the same month's sheet the salary is worked out from, so the
  // figure on this button is the figure that will show up in Payroll.
  useEffect(() => {
    if (!emp) return;
    let alive = true;
    const months = [...new Set(leaveDates(req.from, req.to).map((k) => k.slice(0, 7) as MonthKey))];
    void Promise.all(months.map((m) => getMyMonth(req.empId, m, Date.now())))
      .then((parts) => {
        if (!alive) return;
        const byDate: Record<DateKey, Attendance | undefined> = Object.assign({}, ...parts);
        setCost(leaveCost(req, emp, byDate, settings, Date.now()));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [req, emp, settings]);

  async function answer(approve: boolean, paid: boolean) {
    setFailed(null);
    setBusy(true);
    try {
      await decideLeave(req, { approve, paid });
      onClose();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={req.name} subtitle={place || undefined} onClose={onClose}>
      <Txt semi style={{ fontSize: 18, marginBottom: 4 }}>
        {leaveLineText(req)}
      </Txt>
      {req.reason ? (
        <Txt muted style={{ marginBottom: 14 }}>
          {req.reason}
        </Txt>
      ) : (
        <Txt muted style={{ marginBottom: 14 }}>
          {t('Koi reason nahi likha.')}
        </Txt>
      )}
      <Rule />
      <Gap />
      <Btn label={t('Haan, chhutti de dein')} onPress={() => void answer(true, false)} busy={busy} testID="leave-yes" />
      <Txt small muted style={{ marginTop: 6, marginBottom: 14 }}>
        {cost
          ? leaveCostText(cost)
          : settings.payMode === 'day'
            ? t('In dino ka paisa nahi milega.')
            : t('Mahine ki {n} free chhutti ke baad baaki dino ka paisa apne aap kat jayega.', { n: settings.paidLeavePerMonth })}
      </Txt>
      <Btn
        label={t('Haan, par paisa na kate')}
        kind="outline"
        small
        onPress={() => void answer(true, true)}
        busy={busy}
        testID="leave-yes-paid"
      />
      <Txt small muted style={{ marginTop: 6, marginBottom: 14 }}>
        {t('Sirf khaas halat mein. Poori salary milegi aur free chhutti bhi nahi ginegi.')}
      </Txt>
      <Rule />
      <Gap />
      <Btn label={t('Nahi, reject kar dein')} kind="outline" onPress={() => void answer(false, false)} busy={busy} testID="leave-no" />
      {failed ? <Notice tone="bad" text={failed} /> : null}
      <Txt small muted center style={{ marginTop: 12 }}>
        {t('Jawab staff ke app mein dikh jayega. Baad mein badalna ho to us din ko "Attendance lagayein" se theek kar lein.')}
      </Txt>
    </Sheet>
  );
}

function Item({
  req,
  settings,
  first,
  onPress,
}: {
  req: LeaveRequest;
  settings: Settings;
  first: boolean;
  onPress: () => void;
}) {
  const place = siteName(settings, req.site);
  return (
    <>
      {first ? null : <Rule />}
      <View style={{ paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Txt semi style={{ flexShrink: 1 }}>
            {req.name}
          </Txt>
          {place ? <Pill label={place} tone="kesar" /> : null}
        </View>
        <Txt muted style={{ marginTop: 2 }}>
          {leaveLineText(req)}
        </Txt>
        {req.reason ? (
          <Txt small muted numberOfLines={2} style={{ marginTop: 2 }}>
            {req.reason}
          </Txt>
        ) : null}
        <Btn label={t('Jawab dein')} kind="soft" small onPress={onPress} style={{ marginTop: 10 }} testID="leave-open" />
      </View>
    </>
  );
}

/** Admin's list of chhutti requests waiting for an answer. Shows nothing when there are none. */
export function LeaveRequests({ list, emps, settings }: { list: LeaveRequest[]; emps: Employee[]; settings: Settings }) {
  const [open, setOpen] = useState<LeaveRequest | null>(null);
  if (list.length === 0) return null;
  return (
    <Card>
      <H2>{t('Chhutti ki request')}</H2>
      <Txt small muted style={{ marginBottom: 2, color: C.muted }}>
        {list.length === 1
          ? t('Ek request jawab ka intezaar kar rahi hai.')
          : t('{n} request jawab ka intezaar kar rahi hain.', { n: list.length })}
      </Txt>
      {list.map((r, i) => (
        <Item key={r.id} req={r} settings={settings} first={i === 0} onPress={() => setOpen(r)} />
      ))}
      {open ? (
        <DecideSheet req={open} emp={emps.find((e) => e.id === open.empId)} settings={settings} onClose={() => setOpen(null)} />
      ) : null}
    </Card>
  );
}

/** One "mujhe aaj jaldi jaana hai", with the two buttons that answer it. */
function EarlyItem({ req, settings, first }: { req: EarlyOut; settings: Settings; first: boolean }) {
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function answer(approve: boolean) {
    setBusy(approve ? 'yes' : 'no');
    setFailed(null);
    try {
      await decideEarlyOut(req.id, approve);
    } catch (e) {
      setFailed(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const place = siteName(settings, req.site);
  return (
    <View>
      {first ? null : <Rule />}
      <View style={{ paddingVertical: 12 }}>
        <Row style={{ justifyContent: 'space-between' }} gap={10}>
          <Txt semi style={{ flexShrink: 1 }}>
            {req.name}
          </Txt>
          {req.status === 'pending' ? (
            <Pill label={t('Jawab baaki')} tone="warn" />
          ) : (
            <Pill label={earlyStatusLabel(req.status)} tone={req.status === 'approved' ? 'good' : 'bad'} />
          )}
        </Row>
        <Txt small muted style={{ marginTop: 2 }}>
          {req.createdAt ? t('{time} baje maangi', { time: fmtTime(req.createdAt) }) : ''}
          {place ? '  ·  ' + place : ''}
        </Txt>
        <Txt small style={{ marginTop: 4 }}>
          {t('Wajah: {reason}', { reason: req.reason })}
        </Txt>
        {failed ? <Notice tone="bad" text={failed} /> : null}
        {req.status === 'pending' ? (
          <Row gap={8} style={{ marginTop: 10 }}>
            <Btn
              label={t('Haan, jaa sakte hain')}
              kind="good"
              small
              style={{ flex: 1 }}
              busy={busy === 'yes'}
              onPress={() => void answer(true)}
              testID={`early-yes-${req.empId}`}
            />
            <Btn
              label={t('Nahi')}
              kind="outline"
              small
              style={{ flex: 1 }}
              busy={busy === 'no'}
              onPress={() => void answer(false)}
              testID={`early-no-${req.empId}`}
            />
          </Row>
        ) : null}
      </View>
    </View>
  );
}

/** Today's "jaldi jaana hai" requests: the ones waiting on top. */
export function EarlyOutCard({ list, settings }: { list: EarlyOut[]; settings: Settings }) {
  const live = list.filter((r) => r.status !== 'cancelled');
  if (live.length === 0) return null;
  const waiting = live.filter((r) => r.status === 'pending');
  const sorted = [...waiting, ...live.filter((r) => r.status !== 'pending')];
  return (
    <Card tone={waiting.length > 0 ? 'warn' : undefined}>
      <H2>{t('Aaj jaldi jaane ki request')}</H2>
      <Txt small muted style={{ marginBottom: 2 }}>
        {t('Duty poori hone se pehle jaane ke liye staff ijazat maangta hai. Haan ke bina unka Punch Out nahi hota.')}
      </Txt>
      {sorted.map((r, i) => (
        <EarlyItem key={r.id} req={r} settings={settings} first={i === 0} />
      ))}
    </Card>
  );
}

function answerTone(r: LeaveRequest): Tone {
  return r.status === 'approved' ? 'good' : r.status === 'rejected' ? 'bad' : 'muted';
}

/** The Leaves section: what is waiting for an answer on top, what has been answered underneath. */
export function AdminLeavesScreen({
  list,
  early,
  emps,
  settings,
  view,
  onView,
}: {
  /** Recent requests of the canteen in view, newest first. */
  list: LeaveRequest[];
  /** Today's "jaldi jaana hai" requests of the canteen in view. */
  early: EarlyOut[];
  emps: Employee[];
  settings: Settings;
  view: SiteView;
  onView: (v: SiteView) => void;
}) {
  const waiting = list.filter((r) => r.status === 'pending').sort((a, b) => a.from.localeCompare(b.from));
  const answered = list.filter((r) => r.status === 'approved' || r.status === 'rejected');
  const given = answered.filter((r) => r.status === 'approved').length;
  return (
    <Screen
      title={t('Chhutti')}
      subtitle={t('Request aur unke jawab')}
      tray={
        <Tray>
          <Stat value={waiting.length} label={t('Jawab baaki')} tone={waiting.length > 0 ? 'warn' : undefined} />
          <Stat value={given} label={t('Di gayi')} tone="good" />
          <Stat value={answered.length - given} label={t('Mana ki')} />
        </Tray>
      }
    >
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <EarlyOutCard list={early} settings={settings} />
      <LeaveRequests list={waiting} emps={emps} settings={settings} />
      {waiting.length === 0 && answered.length === 0 && early.length === 0 ? (
        <Empty text={t('Abhi koi chhutti ki request nahi hai.')} />
      ) : null}
      {answered.length > 0 ? (
        <Card>
          <H2>{t('Pichhli chhuttiyan')}</H2>
          <Txt small muted style={{ marginBottom: 2 }}>
            {t('Pichhle 6 mahine: kisne maangi, kis din ki, kya wajah thi aur kya jawab diya.')}
          </Txt>
          {answered.map((r, i) => (
            <View key={r.id}>
              {i === 0 ? null : <Rule />}
              <View style={{ paddingVertical: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <Txt semi style={{ flexShrink: 1 }}>
                    {r.name}
                  </Txt>
                  <Pill label={leaveStatusLabel(r)} tone={answerTone(r)} />
                </View>
                <Txt small muted style={{ marginTop: 2 }}>
                  {leaveLineText(r)}
                  {siteName(settings, r.site) ? `  ·  ${siteName(settings, r.site)}` : ''}
                </Txt>
                <Txt small style={{ marginTop: 4 }}>
                  {r.reason ? t('Wajah: {reason}', { reason: r.reason }) : t('Koi reason nahi likha.')}
                </Txt>
                <Txt small muted style={{ marginTop: 2 }}>
                  {r.createdAt ? t('Maangi {date}', { date: fmtDayMonth(dateKey(r.createdAt)) }) : ''}
                  {r.createdAt && r.decidedAt ? '  ·  ' : ''}
                  {r.decidedAt ? t('Jawab {date}', { date: fmtDayMonth(dateKey(r.decidedAt)) }) : ''}
                </Txt>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
