import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { askLeave, cancelLeave, errorText, watchMyLeaves } from '../data/api';
import { t, tIn } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import {
  LEAVE_AHEAD_DAYS,
  MAX_LEAVE_DAYS,
  leaveLineText,
  leaveProblem,
  leaveProblemText,
  leaveStatusLabel,
  liveLeaves,
} from '../lib/leave';
import type { LeaveRequest } from '../lib/leave';
import { addDays, fmtDateShort, fmtDayMonth } from '../lib/time';
import type { DateKey } from '../lib/time';
import type { Employee } from '../lib/types';
import { sendAdminPush } from '../push';
import { Btn, Card, confirm, Field, Gap, H2, Notice, Pill, Rule, Sheet, Stepper, Txt } from '../ui/kit';
import type { Tone } from '../ui/kit';

function statusTone(r: LeaveRequest): Tone {
  if (r.status === 'approved') return 'good';
  if (r.status === 'rejected') return 'bad';
  if (r.status === 'pending') return 'kesar';
  return 'muted';
}

/** 'Kal, 08 Dec, Mang' near today, plain '15 Dec, Som' further out. */
function dayLabel(key: DateKey, today: DateKey): string {
  if (key === today) return t('Aaj, {date}', { date: fmtDateShort(key) });
  if (key === addDays(today, 1)) return t('Kal, {date}', { date: fmtDateShort(key) });
  return fmtDateShort(key);
}

/** Pick the first day and how many days, write why, send. */
function LeaveSheet({
  emp,
  today,
  existing,
  adminLang,
  onClose,
}: {
  emp: Employee;
  today: DateKey;
  existing: LeaveRequest[];
  adminLang: Lang;
  onClose: () => void;
}) {
  const [start, setStart] = useState<DateKey>(addDays(today, 1));
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const to = addDays(start, days - 1);
  const problem = leaveProblem(start, to, today, existing);
  const last = addDays(today, LEAVE_AHEAD_DAYS);

  async function send() {
    if (problem) return;
    setFailed(null);
    setBusy(true);
    try {
      await askLeave(emp, start, to, reason);
      void sendAdminPush([
        {
          title: tIn(adminLang, '{name} ne chhutti maangi hai', { name: emp.name }),
          body: days > 1 ? `${fmtDayMonth(start)} - ${fmtDayMonth(to)} (${days})` : fmtDayMonth(start),
          at: Date.now(),
        },
      ]).catch(() => {});
      onClose();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={t('Chhutti maangein')} subtitle={t('Admin ke haan kehne par hi chhutti lagegi.')} onClose={onClose}>
      <Txt style={{ marginBottom: 8 }}>{t('Kis din se?')}</Txt>
      <Stepper
        label={dayLabel(start, today)}
        onPrev={() => setStart((d) => (d > today ? addDays(d, -1) : d))}
        onNext={() => setStart((d) => (d < last ? addDays(d, 1) : d))}
        nextDisabled={start >= last}
      />
      <Gap />
      <Txt style={{ marginBottom: 8 }}>{t('Kitne din?')}</Txt>
      <Stepper
        label={t('{n} din', { n: days })}
        onPrev={() => setDays((n) => Math.max(1, n - 1))}
        onNext={() => setDays((n) => Math.min(MAX_LEAVE_DAYS, n + 1))}
        nextDisabled={days >= MAX_LEAVE_DAYS}
      />
      <Gap />
      {days > 1 ? (
        <Txt muted style={{ marginBottom: 10 }}>
          {t('{from} se {to} tak', { from: fmtDayMonth(start), to: fmtDayMonth(to) })}
        </Txt>
      ) : null}
      <Field
        label={t('Reason? (na likhein to bhi chalega)')}
        value={reason}
        onChangeText={setReason}
        placeholder={t('Jaise: ghar jaana hai')}
        autoCapitalize="sentences"
        maxLength={200}
        testID="leave-reason"
      />
      {problem ? <Notice tone="warn" text={leaveProblemText(problem)} /> : null}
      {failed ? <Notice tone="bad" text={failed} /> : null}
      <Btn label={t('Request bhejein')} onPress={() => void send()} busy={busy} testID="leave-send" />
      <Txt small muted center style={{ marginTop: 10 }}>
        {t('Chhutti mile ya na mile, jawab yahin is screen par dikhega.')}
      </Txt>
    </Sheet>
  );
}

function LeaveItem({ r, onTakeBack }: { r: LeaveRequest; onTakeBack: (r: LeaveRequest) => void }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Txt semi style={{ flexShrink: 1 }}>
          {leaveLineText(r)}
        </Txt>
        <Pill label={leaveStatusLabel(r)} tone={statusTone(r)} />
      </View>
      {r.reason ? (
        <Txt small muted style={{ marginTop: 2 }}>
          {r.reason}
        </Txt>
      ) : null}
      {r.status === 'pending' ? (
        <View style={{ alignItems: 'flex-start', marginTop: 8 }}>
          <Btn label={t('Wapas le lein')} kind="outline" small onPress={() => onTakeBack(r)} testID="leave-cancel" />
        </View>
      ) : null}
    </View>
  );
}

/** The staff member's own chhutti corner: ask for days off and see what the admin said. */
export function LeaveCard({ emp, today, adminLang }: { emp: Employee; today: DateKey; adminLang: Lang }) {
  const [list, setList] = useState<LeaveRequest[] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => watchMyLeaves(setList, () => setBlocked(true)), []);

  // An older database has no chhutti rules yet; then this corner simply is not there.
  if (blocked) return null;

  const all = list ?? [];
  const live = liveLeaves(all, today);
  const liveIds = new Set(live.map((r) => r.id));
  const answered = all.filter((r) => !liveIds.has(r.id)).slice(0, 2);

  async function takeBack(r: LeaveRequest) {
    const yes = await confirm(
      t('Request wapas le lein?'),
      t('{range} ki chhutti ki request hat jayegi.', { range: leaveLineText(r) }),
      t('Haan, wapas lein')
    );
    if (yes) await cancelLeave(r.id).catch(() => {});
  }

  return (
    <Card>
      <H2>{t('Chhutti')}</H2>
      {live.length === 0 && answered.length === 0 ? (
        <Txt muted style={{ marginBottom: 12 }}>
          {t('Aage ki chhutti chahiye to yahan se maang lein. Admin ke phone par request chali jayegi.')}
        </Txt>
      ) : null}
      {live.map((r) => (
        <LeaveItem key={r.id} r={r} onTakeBack={(x) => void takeBack(x)} />
      ))}
      {answered.length > 0 ? (
        <>
          {live.length > 0 ? (
            <>
              <Rule />
              <Gap h={10} />
            </>
          ) : null}
          {answered.map((r) => (
            <LeaveItem key={r.id} r={r} onTakeBack={() => {}} />
          ))}
        </>
      ) : null}
      <Btn label={t('Chhutti maangein')} icon="edit" kind="soft" onPress={() => setOpen(true)} testID="leave-ask" />
      {open ? (
        <LeaveSheet emp={emp} today={today} existing={all} adminLang={adminLang} onClose={() => setOpen(false)} />
      ) : null}
    </Card>
  );
}
