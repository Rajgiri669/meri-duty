// The admin's first screen: the whole business at a glance, and a door to every section.
//
// Top to bottom it answers the questions an owner opens the app with: how many came today, is
// anything waiting for me, how is each canteen doing - and then where everything else is.

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { watchDay } from '../../data/api';
import { buildDayRows, dayTotals } from '../../lib/attendance';
import { mapPins } from '../../lib/livemap';
import type { DayRow } from '../../lib/attendance';
import { t } from '../../lib/i18n';
import { siteName, statusLabel } from '../../lib/report';
import { dateKey, fmtDate, fmtMonth, monthKey } from '../../lib/time';
import { SITES, zoneOf } from '../../lib/types';
import type { Attendance, Employee, Settings, SiteNo } from '../../lib/types';
import { DialShelf } from '../../ui/DialRow';
import type { Dial } from '../../ui/DialRow';
import { Icon } from '../../ui/icons';
import type { IconName } from '../../ui/icons';
import { C, Card, F, G, H2, Loading, Notice, Row, Screen, SH, Stat, Tray, Txt } from '../../ui/kit';
import { tap } from '../../ui/motion';
import { UpdateBar } from '../../ui/UpdateBar';
import { DayEditSheet, PeopleSheet, SiteSwitch, viewSite } from './shared';
import type { DayGroup, SiteView } from './shared';

export type Section = 'attendance' | 'map' | 'leaves' | 'payroll' | 'tasks' | 'report' | 'staff' | 'settings';

/** A door to one section: its sign, its name and one line about what is inside right now. */
function Tile({
  icon,
  label,
  note,
  badge,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  note: string;
  badge?: number;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={() => {
        tap('select');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${note}`}
      style={({ pressed }) => [s.tile, pressed && { transform: [{ translateY: 2 }, { scale: 0.98 }] }]}
      testID={testID}
    >
      <View style={s.tileIcon}>
        <Icon name={icon} color={C.kadak} size={24} stroke={2} />
      </View>
      {badge ? (
        <View style={s.tileBadge}>
          <Text style={s.tileBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={s.tileLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={s.tileNote} numberOfLines={1}>
        {note}
      </Text>
    </Pressable>
  );
}

/** Something that is waiting for the admin: one line, and where to deal with it. */
function Todo({ text, onPress, first }: { text: string; onPress: () => void; first: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.todo, !first && s.todoRule]}>
      <View style={s.todoDot} />
      <Txt style={{ flex: 1 }}>{text}</Txt>
      <Icon name="chevRight" color={C.faint} size={20} />
    </Pressable>
  );
}

/** One canteen's morning: its name, how many of its people are in, and a bar that fills as they come. */
function SiteBar({
  name,
  came,
  total,
  out,
  noZone,
  onPress,
}: {
  name: string;
  came: number;
  total: number;
  out: number;
  noZone: boolean;
  onPress: () => void;
}) {
  const part = total > 0 ? Math.min(1, came / total) : 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}: ${came}/${total}`} style={s.site}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Txt semi numberOfLines={1} style={{ flex: 1 }}>
          {name}
        </Txt>
        <Text style={s.siteCount}>
          {came}
          <Text style={s.siteOf}>/{total}</Text>
        </Text>
      </Row>
      <View style={s.track}>
        <View style={[s.fill, { width: `${Math.round(part * 100)}%` }]} />
      </View>
      {noZone ? (
        <Txt small color={C.warn}>
          {t('Location set nahi hai')}
        </Txt>
      ) : out > 0 ? (
        <Txt small color={C.bad}>
          {t('{n} abhi bahar', { n: out })}
        </Txt>
      ) : null}
    </Pressable>
  );
}

export function AdminDashboard({
  settings,
  emps,
  allEmps,
  now,
  pendingCount,
  leaveCount,
  earlyCount,
  taskCount,
  onGo,
  view,
  onView,
}: {
  settings: Settings;
  /** The people of the canteen in view. */
  emps: Employee[];
  /** Everybody, for the canteen-by-canteen bars and to notice staff whose canteen is not set. */
  allEmps: Employee[];
  now: number;
  /** New staff waiting to be approved. */
  pendingCount: number;
  /** Chhutti requests waiting for an answer. */
  leaveCount: number;
  /** "Mujhe aaj jaldi jaana hai" requests waiting for an answer. */
  earlyCount: number;
  /** Tasks given and not finished yet. */
  taskCount: number;
  onGo: (to: Section) => void;
  view: SiteView;
  onView: (v: SiteView) => void;
}) {
  const today = dateKey(now);
  const [byEmp, setByEmp] = useState<Record<string, Attendance> | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<DayRow | null>(null);
  const [group, setGroup] = useState<DayGroup | null>(null);

  useEffect(() => {
    setByEmp(null);
    return watchDay(
      today,
      (d) => {
        setByEmp(d);
        setFailed(false);
      },
      () => setFailed(true)
    );
  }, [today]);

  if (failed) {
    return (
      <Screen title={settings.canteenName} brand subtitle={fmtDate(today)}>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karein.')} />
      </Screen>
    );
  }
  if (!byEmp) return <Loading text={t('Aaj ki attendance aa rahi hai...')} />;

  const rows = buildDayRows(emps, byEmp, today, settings, now);
  const tot = dayTotals(rows);
  const notIn = tot.waiting + tot.absent;
  const came = (list: DayRow[]) => list.filter((r) => r.status === 'present' || r.status === 'half').length;

  // The counter at the top: one dial each, always in the same order so that nobody's dial moves.
  const shelf: Dial[] = [...rows]
    .sort((a, b) => a.emp.name.localeCompare(b.emp.name))
    .map((r) => {
      const here = r.status === 'present' || r.status === 'half';
      return {
        key: r.emp.id,
        name: r.emp.name.trim().split(' ')[0] || r.emp.name,
        fill: r.status === 'present' ? 1 : r.status === 'half' ? 0.5 : 0,
        hot: here && r.att?.inAt != null && r.att.outAt == null && !r.outNow,
        dim: r.status === 'off' || r.status === 'holiday' || r.status === 'leave' || r.status === 'na',
        alert: r.outNow,
        label: `${r.emp.name}: ${statusLabel(r.status)}`,
      };
    });

  const site = viewSite(view);
  const allRows = buildDayRows(allEmps, byEmp, today, settings, now);
  const perSite = SITES.map((n: SiteNo) => {
    const list = allRows.filter((r) => r.emp.site === n);
    return { n, total: list.length, came: came(list), out: list.filter((r) => r.outNow).length, noZone: !zoneOf(settings, n) };
  });
  const noSite = allEmps.filter((e) => e.status === 'approved' && e.site == null).length;
  const noZone = SITES.filter((n) => !zoneOf(settings, n));
  const lost = rows.filter((r) => r.signalLostMin > 0).length;
  const staffCount = emps.filter((e) => e.status === 'approved').length;
  const onMap = mapPins(rows).length;

  const todos: { text: string; to: Section }[] = [];
  if (pendingCount > 0) todos.push({ text: t('{n} naye staff ki request aayi hai.', { n: pendingCount }), to: 'staff' });
  if (earlyCount > 0) {
    todos.push({ text: t('{n} staff aaj jaldi jaane ki ijazat maang rahe hain.', { n: earlyCount }), to: 'leaves' });
  }
  if (leaveCount > 0) todos.push({ text: t('{n} chhutti ki request jawab ka intezaar kar rahi hai.', { n: leaveCount }), to: 'leaves' });
  if (tot.outNow > 0) todos.push({ text: t('{n} staff abhi zone ke bahar hai.', { n: tot.outNow }), to: 'map' });
  if (lost > 0) todos.push({ text: t('{n} staff ki location nahi mil rahi.', { n: lost }), to: 'attendance' });
  if (noSite > 0) todos.push({ text: t('{n} staff ki canteen abhi chuni nahi gayi.', { n: noSite }), to: 'staff' });
  if (noZone.length > 0) {
    todos.push({
      text: t('{places} ki location abhi set nahi hai.', { places: noZone.map((n) => siteName(settings, n)).join(', ') }),
      to: 'settings',
    });
  }

  return (
    <Screen
      title={settings.canteenName}
      brand
      subtitle={
        site == null
          ? t('Aaj, {date}', { date: fmtDate(today) })
          : `${siteName(settings, site)}, ${t('Aaj, {date}', { date: fmtDate(today) })}`
      }
      hero={
        <View style={{ gap: 16 }}>
          <View style={{ paddingHorizontal: 18 }}>
            <SiteSwitch settings={settings} value={view} onChange={onView} dark />
          </View>
          {shelf.length > 0 ? (
            <DialShelf
              items={shelf}
              onPress={(id) => {
                const row = rows.find((r) => r.emp.id === id);
                if (row) setEditing(row);
              }}
            />
          ) : null}
        </View>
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
      <UpdateBar settings={settings} />

      {todos.length > 0 ? (
        <Card flush tone="warn">
          <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
            <H2 style={{ marginBottom: 2 }}>{t('Dhyan dein')}</H2>
          </View>
          {todos.map((x, i) => (
            <Todo key={x.text} text={x.text} first={i === 0} onPress={() => onGo(x.to)} />
          ))}
        </Card>
      ) : null}

      <Card>
        <H2>{t('Canteen')}</H2>
        <View style={{ gap: 14 }}>
          {perSite.map((p) => (
            <SiteBar
              key={p.n}
              name={siteName(settings, p.n)}
              came={p.came}
              total={p.total}
              out={p.out}
              noZone={p.noZone}
              onPress={() => {
                onView(String(p.n) as SiteView);
                onGo('attendance');
              }}
            />
          ))}
        </View>
      </Card>

      <View style={s.grid}>
        <Tile
          icon="check"
          label={t('Attendance')}
          note={t('{came}/{total} aaye', { came: tot.present + tot.half, total: rows.length })}
          onPress={() => onGo('attendance')}
          testID="go-attendance"
        />
        <Tile
          icon="pin"
          label={t('Map')}
          note={onMap > 0 ? t('{n} duty par', { n: onMap }) : t('Sab staff ek saath')}
          onPress={() => onGo('map')}
          testID="go-map"
        />
        <Tile
          icon="leaf"
          label={t('Chhutti')}
          note={leaveCount + earlyCount > 0 ? t('{n} naye request', { n: leaveCount + earlyCount }) : t('Koi request nahi')}
          badge={leaveCount + earlyCount}
          onPress={() => onGo('leaves')}
          testID="go-leaves"
        />
        <Tile icon="wallet" label={t('Payroll')} note={fmtMonth(monthKey(now))} onPress={() => onGo('payroll')} testID="go-payroll" />
        <Tile
          icon="edit"
          label={t('Task')}
          note={taskCount > 0 ? t('{n} baaki', { n: taskCount }) : t('Sab poore')}
          onPress={() => onGo('tasks')}
          testID="go-tasks"
        />
        <Tile icon="report" label={t('Report')} note={t('Roz ki report')} onPress={() => onGo('report')} testID="go-report" />
        <Tile
          icon="people"
          label={t('Staff')}
          note={t('{n} log', { n: staffCount })}
          badge={pendingCount}
          onPress={() => onGo('staff')}
          testID="go-staff"
        />
        <Tile icon="settings" label={t('Settings')} note={t('Canteen, timing, niyam')} onPress={() => onGo('settings')} testID="go-settings" />
      </View>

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
        <DayEditSheet emp={editing.emp} date={editing.date} att={editing.att} settings={settings} onClose={() => setEditing(null)} />
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 20,
    padding: 14,
    backgroundColor: C.card,
    backgroundImage: G.card,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    boxShadow: SH.card,
  },
  tileIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.gold,
    backgroundImage: G.gold,
    boxShadow: SH.small,
    marginBottom: 10,
  },
  tileBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    backgroundColor: C.bad,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadgeText: { fontFamily: F.bold, color: '#FFFFFF', fontSize: 13, lineHeight: 18 },
  tileLabel: { fontFamily: F.bold, fontSize: 17, lineHeight: 24, color: C.ink },
  tileNote: { fontFamily: F.reg, fontSize: 13.5, lineHeight: 20, color: C.muted },
  todo: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  todoRule: { borderTopWidth: 1, borderTopColor: 'rgba(143,94,0,0.18)' },
  todoDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.kesar },
  site: { gap: 5 },
  siteCount: { fontFamily: F.bold, fontSize: 18, lineHeight: 24, color: C.ink },
  siteOf: { fontFamily: F.med, fontSize: 14, color: C.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: C.mutedBg, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: C.kesar, backgroundImage: G.gold },
});
