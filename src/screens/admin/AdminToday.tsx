import React, { useEffect, useState } from 'react';

import { watchDay } from '../../data/api';
import { buildDayRows, dayTotals } from '../../lib/attendance';
import type { DayRow } from '../../lib/attendance';
import { t } from '../../lib/i18n';
import { siteName } from '../../lib/report';
import { addDays, dateKey, fmtDate, fmtDateShort } from '../../lib/time';
import type { Attendance, Employee, Settings } from '../../lib/types';
import { Btn, Card, Empty, Gap, Loading, Notice, Screen, Stat, Stepper, Tray } from '../../ui/kit';
import { DayEditSheet, DayRowItem, MarkSheet, PeopleSheet, rowPlace, SiteSwitch, viewSite } from './shared';
import type { DayGroup, SiteView } from './shared';

/**
 * The Attendance section: today, person by person. Who is in, who is outside the zone right now, who
 * has not come - and the place where the admin marks a day by hand. Tapping a name opens that
 * person's day: their selfies, timeline and where their phone last was.
 */
export function AdminToday({
  settings,
  emps,
  now,
  view,
  onView,
}: {
  settings: Settings;
  /** The people of the canteen in view. */
  emps: Employee[];
  now: number;
  view: SiteView;
  onView: (v: SiteView) => void;
}) {
  const today = dateKey(now);
  // The admin can step back through the days and put right whatever was missed.
  const [date, setDate] = useState(today);
  const [byEmp, setByEmp] = useState<Record<string, Attendance> | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<DayRow | null>(null);
  const [marking, setMarking] = useState(false);
  const [group, setGroup] = useState<DayGroup | null>(null);

  useEffect(() => {
    setByEmp(null);
    return watchDay(
      date,
      (d) => {
        setByEmp(d);
        setFailed(false);
      },
      () => setFailed(true)
    );
  }, [date]);

  if (failed) {
    return (
      <Screen title={t('Attendance')} subtitle={fmtDate(date)}>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karein.')} />
      </Screen>
    );
  }
  if (!byEmp) return <Loading text={t('Aaj ki attendance aa rahi hai...')} />;

  const rows = buildDayRows(emps, byEmp, date, settings, now);
  const tot = dayTotals(rows);
  // People who need attention first: outside now, then not arrived, then the rest.
  const rank = (r: DayRow) => (r.outNow ? 0 : r.signalLostMin > 0 ? 1 : r.status === 'waiting' ? 2 : 3);
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b) || a.emp.name.localeCompare(b.emp.name));
  const notIn = tot.waiting + tot.absent;
  const site = viewSite(view);
  // The sheet is given the live record, so a punch that lands while it is open shows up in it.
  const open = editing ? rows.find((r) => r.emp.id === editing.emp.id) ?? editing : null;

  return (
    <Screen
      title={t('Attendance')}
      subtitle={
        site == null
          ? date === today
            ? t('Aaj, {date}', { date: fmtDate(today) })
            : fmtDate(date)
          : `${siteName(settings, site)}, ${date === today ? t('Aaj, {date}', { date: fmtDate(today) }) : fmtDate(date)}`
      }
      tray={
        <Tray>
          <Stat value={tot.present + tot.half} label={t('Aaye')} tone="good" onPress={() => setGroup('came')} testID="stat-came" />
          <Stat
            value={tot.outNow}
            label={t('Bahar hain')}
            tone={tot.outNow > 0 ? 'bad' : undefined}
            onPress={() => setGroup('out')}
            testID="stat-out"
          />
          <Stat
            value={notIn}
            label={t('Nahi aaye')}
            tone={notIn > 0 ? 'warn' : undefined}
            onPress={() => setGroup('notIn')}
            testID="stat-notin"
          />
          <Stat value={tot.late} label={t('Late')} onPress={() => setGroup('late')} testID="stat-late" />
        </Tray>
      }
    >
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <Stepper
        label={date === today ? t('Aaj, {date}', { date: fmtDateShort(date) }) : fmtDate(date)}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
        nextDisabled={date >= today}
        testID="step-day"
      />
      <Gap h={8} />
      {date !== today ? (
        <>
          <Notice text={t('Ye pichhla din hai. Yahan se us din ki attendance theek ki ja sakti hai.')} />
          <Btn label={t('Aaj par wapas jayein')} kind="soft" small onPress={() => setDate(today)} testID="back-to-today" />
          <Gap />
        </>
      ) : null}
      {rows.length === 0 ? (
        <Empty
          text={t('Abhi koi staff nahi juda hai.\nStaff apne phone mein app kholkar "Main staff hoon" se request bhejenge. Bina phone wale staff ko aap "Staff" tab se jod sakte hain.')}
        />
      ) : (
        <>
          <Btn label={t('Attendance lagayein')} icon="edit" kind="soft" onPress={() => setMarking(true)} testID="open-mark" />
          <Gap />
          <Card flush>
            {sorted.map((r, i) => (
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
      {open ? <DayEditSheet emp={open.emp} date={open.date} att={open.att} settings={settings} onClose={() => setEditing(null)} /> : null}
      {marking ? <MarkSheet date={date} rows={rows} onClose={() => setMarking(false)} /> : null}
    </Screen>
  );
}
