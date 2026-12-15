import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Keyboard, Platform, View } from 'react-native';

import {
  saveSettings,
  watchEarlyOutsOn,
  watchEmployees,
  watchLeavesSince,
  watchSettings,
  watchTasksSince,
} from '../../data/api';
import type { EarlyOut } from '../../lib/early';
import { getLang, t } from '../../lib/i18n';
import type { Lang } from '../../lib/i18n';
import type { LeaveRequest } from '../../lib/leave';
import { siteName } from '../../lib/report';
import type { Task } from '../../lib/task';
import { addDays, dateKey } from '../../lib/time';
import { APP_NAME } from '../../lib/types';
import type { Employee, Settings } from '../../lib/types';
import { registerAdminDevice, scheduleDailyReport } from '../../push';
import type { RegisterResult } from '../../push';
import { Btn, C, FloatingBarSpace, Loading, Notice, Screen } from '../../ui/kit';
import { BAR_HEIGHT, TabBar } from '../../ui/TabBar';
import type { TabItem } from '../../ui/TabBar';
import { AdminDashboard } from './AdminDashboard';
import type { Section } from './AdminDashboard';
import { AdminLeavesScreen } from './AdminLeaves';
import { AdminMap } from './AdminMap';
import { AdminMore } from './AdminMore';
import { AdminPayroll, AdminReports } from './AdminReports';
import { AdminSettings } from './AdminSettings';
import { AdminStaff } from './AdminStaff';
import { AdminTasks } from './AdminTasks';
import { AdminToday } from './AdminToday';
import { viewSite } from './shared';
import type { SiteView } from './shared';

/** What is on the bar along the bottom. Everything else is reached through "Aur" or the dashboard. */
type BarTab = 'home' | 'attendance' | 'leaves' | 'payroll' | 'more';
type Tab = 'home' | 'more' | Section;

const ON_BAR: Tab[] = ['home', 'attendance', 'leaves', 'payroll', 'more'];

/** How far back the Leaves and Task sections look. */
const LEAVE_DAYS = 180;
const TASK_DAYS = 14;

// Changing the language redraws every screen from scratch. These three are kept outside the
// screens so that the admin stays on the same tab, a reminder tap is acted on only once, and the
// database is told about a language choice only once.
let lastTab: Tab = 'home';
let lastView: SiteView = 'all';
let handledTap: string | null = null;
let toldLang: Lang | null = null;

/** Notices when the admin taps the daily "report is ready" reminder. Phone app only. */
function ReportTapWatcher({ onTap }: { onTap: () => void }) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last) return;
    const n = last.notification;
    if ((n.request.content.data as any)?.type !== 'dailyReport') return;
    const id = `${n.request.identifier}:${n.date}`;
    if (handledTap === id) return;
    handledTap = id;
    onTap();
  }, [last, onTap]);
  return null;
}

/** Everything the admin sees after signing in: the dashboard, and a section for each part of the job. */
export function AdminRoot({ email }: { email: string }) {
  const [tab, setTabState] = useState<Tab>(lastTab);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [emps, setEmps] = useState<Employee[] | null>(null);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [early, setEarly] = useState<EarlyOut[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [now, setNow] = useState(Date.now());
  const [push, setPush] = useState<RegisterResult | null>(null);
  const [jump, setJump] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [typing, setTyping] = useState(false);

  const setTab = useCallback((next: Tab) => {
    lastTab = next;
    setTabState(next);
  }, []);
  const [view, setViewState] = useState<SiteView>(lastView);
  const setView = useCallback((next: SiteView) => {
    lastView = next;
    setViewState(next);
  }, []);

  useEffect(() => watchSettings(setSettings, () => setFailed(true)), [attempt]);
  useEffect(() => watchEmployees(setEmps, () => setFailed(true)), [attempt]);
  // Chhutti requests are their own thing: an older database has no rules for them, so a refusal
  // here must not take down the whole screen.
  const today = dateKey(now);
  useEffect(() => watchLeavesSince(addDays(today, -LEAVE_DAYS), setLeaves, () => setLeaves([])), [attempt, today]);
  // Tasks came in 1.2.0; a database still on older rules refuses them, which must not break the rest.
  useEffect(() => watchTasksSince(addDays(today, -TASK_DAYS), setTasks, () => setTasks([])), [attempt, today]);
  // "Jaldi jaana hai", today's only. An older database has no rules for it: then there are none.
  useEffect(() => watchEarlyOutsOn(today, setEarly, () => setEarly([])), [attempt, today]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  // The floating bar would sit on top of the keyboard and hide what is being typed.
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const tryPush = useCallback(() => {
    setPush(null);
    registerAdminDevice()
      .then(setPush)
      .catch(() => setPush({ ok: false, reason: 'failed' }));
  }, []);
  useEffect(tryPush, [tryPush]);

  const reportTime = settings?.reportTime;
  useEffect(() => {
    // Needs the notification permission, which registerAdminDevice() has asked for by now.
    if (reportTime && push) void scheduleDailyReport(reportTime).catch(() => {});
  }, [reportTime, push]);

  // Staff phones write their alerts ("Rahul aa gaye") in the language this phone reads.
  const adminLang = settings?.adminLang;
  useEffect(() => {
    const mine = getLang();
    if (!adminLang || toldLang === mine) return;
    toldLang = mine;
    if (adminLang !== mine) {
      void saveSettings({ adminLang: mine }).catch(() => {
        toldLang = null;
      });
    }
  }, [adminLang]);

  const onReportTap = useCallback(() => {
    setTab('report');
    // A clock reading, not a counter: it must keep growing even after the screens are redrawn.
    setJump(Date.now());
  }, [setTab]);

  if (failed) {
    return (
      <Screen title={APP_NAME} brand>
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
  if (!settings || !emps) return <Loading text={t('Khul raha hai...')} />;
  const pendingCount = emps.filter((e) => e.status === 'pending').length;
  // One canteen in view: only its people (new requests always show, so none is missed).
  const site = viewSite(view);
  const shown = site == null ? emps : emps.filter((e) => e.site === site || e.status === 'pending');
  const shownLeaves = site == null ? leaves : leaves.filter((l) => l.site === site);
  const shownEarly = site == null ? early : early.filter((r) => r.site === site);
  const earlyCount = shownEarly.filter((r) => r.status === 'pending').length;
  const shownTasks = site == null ? tasks : tasks.filter((x) => x.site === site);
  const leaveCount = shownLeaves.filter((l) => l.status === 'pending').length;
  const taskCount = shownTasks.filter((x) => !x.done).length;
  const switcher = { view, onView: setView };
  // Reports for one canteen carry its name after the organisation's.
  const reportSettings = site == null ? settings : { ...settings, canteenName: `${settings.canteenName} - ${siteName(settings, site)}` };
  const toMore = () => setTab('more');

  const bar: TabItem<BarTab>[] = [
    { key: 'home', label: t('Dashboard'), icon: 'grid' },
    { key: 'attendance', label: t('Attendance'), icon: 'check' },
    { key: 'leaves', label: t('Chhutti'), icon: 'leaf', badge: leaveCount + earlyCount },
    { key: 'payroll', label: t('Payroll'), icon: 'wallet' },
    { key: 'more', label: t('Aur'), icon: 'menu', badge: pendingCount },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.milk }}>
      {Platform.OS !== 'web' ? <ReportTapWatcher onTap={onReportTap} /> : null}
      <FloatingBarSpace.Provider value={typing ? 0 : BAR_HEIGHT + 22}>
        {tab === 'home' ? (
          <AdminDashboard
            settings={settings}
            emps={shown}
            allEmps={emps}
            now={now}
            pendingCount={pendingCount}
            leaveCount={leaveCount}
            earlyCount={earlyCount}
            taskCount={taskCount}
            onGo={setTab}
            {...switcher}
          />
        ) : tab === 'attendance' ? (
          <AdminToday settings={settings} emps={shown} now={now} {...switcher} />
        ) : tab === 'leaves' ? (
          <AdminLeavesScreen list={shownLeaves} early={shownEarly} emps={shown} settings={settings} {...switcher} />
        ) : tab === 'payroll' ? (
          <AdminPayroll settings={reportSettings} emps={shown} now={now} {...switcher} />
        ) : tab === 'more' ? (
          <AdminMore onGo={setTab} counts={{ staff: pendingCount, tasks: taskCount }} />
        ) : tab === 'map' ? (
          <AdminMap settings={settings} emps={shown} now={now} onBack={toMore} {...switcher} />
        ) : tab === 'tasks' ? (
          <AdminTasks tasks={shownTasks} emps={shown} settings={settings} now={now} onBack={toMore} {...switcher} />
        ) : tab === 'report' ? (
          <AdminReports settings={reportSettings} emps={shown} now={now} jumpToToday={jump} onBack={toMore} {...switcher} />
        ) : tab === 'staff' ? (
          <AdminStaff emps={shown} leaves={shownLeaves} settings={settings} onBack={toMore} {...switcher} />
        ) : (
          <AdminSettings settings={settings} email={email} push={push} onRetryPush={tryPush} onBack={toMore} />
        )}
      </FloatingBarSpace.Provider>
      {typing ? null : (
        <TabBar tabs={bar} value={(ON_BAR.includes(tab) ? tab : 'more') as BarTab} onChange={setTab} />
      )}
    </View>
  );
}
