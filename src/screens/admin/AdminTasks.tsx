// Tasks: work the admin gives one staff member for a day ("freezer saaf karna"). The staff member
// sees it on their home screen and ticks it off; the admin sees here what is done and what is not.

import React, { useState } from 'react';
import { View } from 'react-native';

import { addTask, deleteTask, errorText, finishTask } from '../../data/api';
import { t } from '../../lib/i18n';
import { siteName } from '../../lib/report';
import { isOverdue } from '../../lib/task';
import type { Task } from '../../lib/task';
import { addDays, dateKey, fmtDateShort, fmtTime } from '../../lib/time';
import type { DateKey } from '../../lib/time';
import type { Employee, Settings } from '../../lib/types';
import { Btn, Card, Chips, confirm, Empty, Field, Gap, H2, Notice, Pill, Row, Rule, Screen, Sheet, Stat, Tray, Txt } from '../../ui/kit';
import { SiteSwitch } from './shared';
import type { SiteView } from './shared';

function NewTaskSheet({ emps, today, onClose }: { emps: Employee[]; today: DateKey; onClose: () => void }) {
  const [empId, setEmpId] = useState('');
  const [text, setText] = useState('');
  const [due, setDue] = useState<DateKey>(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return setError(t('Staff chunein.'));
    if (text.trim().length < 3) return setError(t('Kaam likhein.'));
    setError(null);
    setBusy(true);
    try {
      await addTask(emp, text, due);
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={t('Naya task')} onClose={onClose}>
      <Chips label={t('Kisko')} options={emps.map((e) => ({ value: e.id, label: e.name }))} value={empId} onChange={setEmpId} />
      <Field label={t('Kya kaam')} value={text} onChangeText={setText} maxLength={200} placeholder={t('Jaise: freezer saaf karna')} testID="task-text" />
      <Chips
        label={t('Kab')}
        options={[
          { value: today, label: t('Aaj') },
          { value: addDays(today, 1), label: t('Kal') },
        ]}
        value={due}
        onChange={setDue}
      />
      {error ? <Notice tone="bad" text={error} /> : null}
      <Btn label={t('Task de dein')} onPress={() => void save()} busy={busy} testID="task-save" />
    </Sheet>
  );
}

function TaskRow({ task, settings, today, first }: { task: Task; settings: Settings; today: DateKey; first: boolean }) {
  const [busy, setBusy] = useState(false);
  const late = isOverdue(task, today);
  const place = siteName(settings, task.site);

  async function remove() {
    const yes = await confirm(t('Task hata dein?'), task.text, t('Haan, hata dein'));
    if (yes) await deleteTask(task.id).catch(() => {});
  }

  return (
    <>
      {first ? null : <Rule />}
      <View style={{ paddingVertical: 12 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={10}>
          <Txt semi style={{ flex: 1 }}>
            {task.text}
          </Txt>
          {task.done ? <Pill label={t('Ho gaya')} tone="good" /> : late ? <Pill label={t('Reh gaya')} tone="bad" /> : <Pill label={t('Baaki')} tone="kesar" />}
        </Row>
        <Txt small muted style={{ marginTop: 2 }}>
          {task.name}
          {place ? `  ·  ${place}` : ''}
          {'  ·  '}
          {task.done && task.doneAt != null
            ? t('{date}, {time} par poora', { date: fmtDateShort(dateKey(task.doneAt)), time: fmtTime(task.doneAt) })
            : fmtDateShort(task.due)}
        </Txt>
        <Row gap={8} style={{ marginTop: 8 }}>
          {task.done ? null : (
            <Btn
              label={t('Ho gaya')}
              icon="check"
              kind="soft"
              small
              style={{ flex: 1 }}
              busy={busy}
              onPress={() => {
                setBusy(true);
                void finishTask(task.id).finally(() => setBusy(false));
              }}
            />
          )}
          <Btn label={t('Hatayein')} kind="ghost" small style={{ flex: 1 }} onPress={() => void remove()} />
        </Row>
      </View>
    </>
  );
}

export function AdminTasks({
  tasks,
  emps,
  settings,
  now,
  view,
  onView,
  onBack,
}: {
  /** Recent tasks of the canteen in view, open ones first. */
  tasks: Task[];
  emps: Employee[];
  settings: Settings;
  now: number;
  view: SiteView;
  onView: (v: SiteView) => void;
  onBack: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const today = dateKey(now);
  const open = tasks.filter((x) => !x.done);
  const done = tasks.filter((x) => x.done);
  const staff = emps.filter((e) => e.status === 'approved').sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Screen
      title={t('Task')}
      subtitle={t('Staff ko diya gaya kaam')}
      onBack={onBack}
      tray={
        <Tray>
          <Stat value={open.length} label={t('Baaki')} tone={open.length > 0 ? 'warn' : undefined} />
          <Stat value={open.filter((x) => isOverdue(x, today)).length} label={t('Reh gaye')} />
          <Stat value={done.length} label={t('Poore')} tone="good" />
        </Tray>
      }
    >
      <SiteSwitch settings={settings} value={view} onChange={onView} />
      <Btn label={t('Naya task dein')} icon="plus" onPress={() => setAdding(true)} testID="task-new" />
      <Gap />
      {tasks.length === 0 ? (
        <Empty text={t('Abhi koi task nahi diya.')} />
      ) : (
        <>
          {open.length > 0 ? (
            <Card>
              <H2>{t('Baaki kaam')}</H2>
              {open.map((x, i) => (
                <TaskRow key={x.id} task={x} settings={settings} today={today} first={i === 0} />
              ))}
            </Card>
          ) : null}
          {done.length > 0 ? (
            <Card>
              <H2>{t('Poore hue')}</H2>
              {done.map((x, i) => (
                <TaskRow key={x.id} task={x} settings={settings} today={today} first={i === 0} />
              ))}
            </Card>
          ) : null}
        </>
      )}
      {adding ? <NewTaskSheet emps={staff} today={today} onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}
