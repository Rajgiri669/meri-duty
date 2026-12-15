import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Image, Linking, Platform, ScrollView, Share, View } from 'react-native';

import { adminMarkDays, adminSetDay, errorText, getSelfies } from '../../data/api';
import type { DaySelfies } from '../../data/api';
import type { DayRow, DayStatus } from '../../lib/attendance';
import { t } from '../../lib/i18n';
import { awayLine, siteName, statusLabel, whatsAppLinks } from '../../lib/report';
import { dayTimeline } from '../../lib/timeline';
import type { TimelineEvent } from '../../lib/timeline';
import {
  dateKey,
  fmtCount,
  fmtDate,
  fmtDur,
  fmtTime,
  keyToMs,
  MIN_MS,
  minutesOfDay,
  parseHHMM,
  toHHMM,
} from '../../lib/time';
import type { DateKey } from '../../lib/time';
import { SITES } from '../../lib/types';
import type { AdminDayStatus, Attendance, Employee, Settings, SiteNo } from '../../lib/types';
import {
  Btn,
  C,
  Card,
  Chip,
  Choice,
  Field,
  Gap,
  H2,
  Initial,
  ListRow,
  Notice,
  notify,
  Pill,
  Row,
  Sheet,
  Txt,
} from '../../ui/kit';
import type { Tone } from '../../ui/kit';
import { jobLabel } from '../EmployeeForm';

/** Opens the phone's share menu. In a browser, copies the text instead. */
export async function shareText(text: string): Promise<void> {
  if (Platform.OS === 'web') {
    await copyText(text, t('Ab ise WhatsApp ya kahin bhi paste kar sakte hain.'));
    return;
  }
  await Share.share({ message: text }).catch(() => {});
}

export async function copyText(text: string, after?: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(text);
    notify(t('Copy ho gaya'), after ?? text);
  } catch {
    notify(t('Copy nahi ho paaya'), text);
  }
}

/**
 * Opens WhatsApp with the text already typed, in the chat of the given 10-digit number, or on
 * WhatsApp's "choose a chat" screen when there is no number. The person only has to press Send.
 * Without WhatsApp on the phone, the ordinary share menu opens instead.
 */
export async function sendWhatsApp(text: string, mobile10: string): Promise<void> {
  const links = whatsAppLinks(text, mobile10);
  if (Platform.OS === 'web') {
    await Linking.openURL(links.web).catch(() => shareText(text));
    return;
  }
  try {
    await Linking.openURL(links.app);
  } catch {
    await Share.share({ message: text }).catch(() => {});
  }
}

export function statusTone(s: DayStatus): Tone {
  switch (s) {
    case 'present':
      return 'good';
    case 'half':
    case 'waiting':
      return 'warn';
    case 'absent':
      return 'bad';
    case 'leave':
      return 'kesar';
    default:
      return 'muted';
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Txt small>
      <Txt small muted>
        {label}{' '}
      </Txt>
      {value}
    </Txt>
  );
}

/** Which canteen's people the admin is looking at: all of them, or one by number. */
export type SiteView = 'all' | '1' | '2' | '3' | '4';

export function viewSite(v: SiteView): SiteNo | null {
  return v === 'all' ? null : (Number(v) as SiteNo);
}

/** "Sabhi | Cafeteria | Sport Complex | ..." along the top of the admin's screens. */
export function SiteSwitch({
  settings,
  value,
  onChange,
  dark,
}: {
  settings: Settings;
  value: SiteView;
  onChange: (v: SiteView) => void;
  dark?: boolean;
}) {
  const options: { value: SiteView; label: string }[] = [
    { value: 'all', label: t('Sabhi') },
    ...SITES.map((n) => ({ value: String(n) as SiteView, label: siteName(settings, n) })),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingRight: 4 }}
      style={{ marginBottom: 12 }}
    >
      {options.map((o) => (
        <Chip key={o.value} label={o.label} on={o.value === value} dark={dark} onPress={() => onChange(o.value)} />
      ))}
    </ScrollView>
  );
}

/**
 * The canteen to show on a person's row: with both canteens in view, their own canteen; with one in
 * view, only a note when they punched IN at the other one. Someone working at the other canteen
 * today is always said so.
 */
export function rowPlace(settings: Settings, view: SiteView, row: DayRow): string {
  const away = awayLine(settings, row.emp.site, row.att?.site);
  if (view !== 'all') return away;
  const home = siteName(settings, row.emp.site);
  return away ? t('{home}, aaj {place} mein', { home, place: siteName(settings, row.att?.site) }) : home;
}

/** One person's day as a row of a list. Used on the Today screen and in the daily report. */
export function DayRowItem({
  row,
  now,
  first,
  place,
  onPress,
}: {
  row: DayRow;
  now: number;
  first?: boolean;
  /** The canteen where IN was punched, when there are two. */
  place?: string;
  onPress?: () => void;
}) {
  const a = row.att;
  const open = a && row.outNow ? a.outs[a.outs.length - 1] : null;
  const noPhone = !row.emp.deviceUid;
  return (
    <ListRow first={first} onPress={onPress} label={`${row.emp.name}: ${statusLabel(row.status)}`} testID={`day-${row.emp.name}`}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Initial name={row.emp.name} tone={row.outNow ? 'bad' : statusTone(row.status)} />
        <View style={{ flex: 1 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Txt semi numberOfLines={1}>
                {row.emp.name}
              </Txt>
            </View>
            <Row gap={6} wrap style={{ justifyContent: 'flex-end', flexShrink: 1 }}>
              {row.late ? <Pill label={t('Late')} tone="warn" /> : null}
              {row.early ? <Pill label={t('Jaldi gaye')} tone="warn" /> : null}
              <Pill label={statusLabel(row.status)} tone={statusTone(row.status)} />
            </Row>
          </Row>

          {a?.inAt != null ? (
            <Row gap={14} wrap style={{ marginTop: 2 }}>
              <Fact label="Punch In" value={fmtTime(a.inAt)} />
              {a.outAt != null ? (
                <Fact label="Punch Out" value={fmtTime(a.outAt)} />
              ) : (
                <Txt small color={row.date === dateKey(now) ? C.good : C.muted}>
                  {row.date === dateKey(now) ? t('Duty par hain') : t('Punch Out nahi kiya')}
                </Txt>
              )}
              {a.outAt != null && row.workedMin != null ? <Txt small muted>{fmtDur(row.workedMin)}</Txt> : null}
              {place ? <Pill label={place} tone="kesar" /> : null}
            </Row>
          ) : (
            <Txt small muted>
              {noPhone ? t('{job}, bina phone', { job: jobLabel(row.emp.job) }) : jobLabel(row.emp.job)}
            </Txt>
          )}

          {open ? (
            <Txt small semi color={C.bad} style={{ marginTop: 2 }}>
              {t('Abhi zone ke bahar hain: {time} se ({dur})', { time: fmtTime(open.l), dur: fmtDur((now - open.l) / MIN_MS) })}
            </Txt>
          ) : null}
          {row.outCount > 0 ? (
            <Txt small muted style={{ marginTop: 2 }}>
              {t('Bahar gaye: {count} baar, kul {dur}', { count: row.outCount, dur: fmtDur(row.outsideMin) })}
            </Txt>
          ) : null}
          {row.signalLostMin > 0 ? (
            <Txt small semi color={C.warn} style={{ marginTop: 2 }}>
              {t('{dur} se location nahi mil rahi (phone ki location band hai ya phone band hai)', { dur: fmtDur(row.signalLostMin) })}
            </Txt>
          ) : null}
          {a && a.gapMin > 0 ? (
            <Txt small muted style={{ marginTop: 2 }}>
              {t('Phone ka signal band raha: {dur}', { dur: fmtDur(a.gapMin) })}
            </Txt>
          ) : null}
          {a?.mock ? (
            <Txt small semi color={C.bad} style={{ marginTop: 2 }}>
              {t('Nakli (fake) GPS pakda gaya')}
            </Txt>
          ) : null}
          {a?.adminStatus ? (
            <Txt small muted style={{ marginTop: 2 }}>
              {a.note ? t('Admin ne lagaya: {note}', { note: a.note }) : t('Admin ne lagaya')}
            </Txt>
          ) : null}
        </View>
      </Row>
    </ListRow>
  );
}

/** One of the four figures on the day's counter. */
export type DayGroup = 'came' | 'out' | 'notIn' | 'late' | 'leave';

/** The people behind one figure, by name. */
export function groupRows(rows: DayRow[], g: DayGroup): DayRow[] {
  const keep = (r: DayRow) => {
    if (g === 'came') return r.status === 'present' || r.status === 'half';
    if (g === 'out') return r.outNow;
    if (g === 'notIn') return r.status === 'waiting' || r.status === 'absent';
    if (g === 'leave') return r.status === 'leave' || r.status === 'off' || r.status === 'holiday';
    return r.late;
  };
  return rows.filter(keep).sort((a, b) => a.emp.name.localeCompare(b.emp.name));
}

function groupTitle(g: DayGroup): string {
  if (g === 'came') return t('Aaj aaye');
  if (g === 'out') return t('Abhi zone ke bahar');
  if (g === 'notIn') return t('Aaj nahi aaye');
  if (g === 'leave') return t('Chhutti aur weekly off');
  return t('Aaj late aaye');
}

function groupEmpty(g: DayGroup): string {
  if (g === 'came') return t('Abhi tak koi nahi aaya.');
  if (g === 'out') return t('Sab apne zone ke andar hain.');
  if (g === 'notIn') return t('Sab aa gaye hain.');
  if (g === 'leave') return t('Is din kisi ki chhutti nahi thi.');
  return t('Koi late nahi aaya.');
}

/**
 * The names behind one of the day's figures: tap "8 aaye" and those eight are here, tap "nahi aaye"
 * and the missing ones are. Tapping a name opens that person's day.
 */
export function PeopleSheet({
  settings,
  view,
  rows,
  group,
  now,
  onClose,
  onOpen,
}: {
  settings: Settings;
  view: SiteView;
  /** The whole day, already built; the sheet picks its own people out of it. */
  rows: DayRow[];
  group: DayGroup;
  now: number;
  onClose: () => void;
  onOpen: (row: DayRow) => void;
}) {
  const list = groupRows(rows, group);
  return (
    <Sheet visible title={groupTitle(group)} subtitle={t('{n} log', { n: list.length })} onClose={onClose}>
      {list.length === 0 ? (
        <Notice text={groupEmpty(group)} />
      ) : (
        <Card flush>
          {list.map((r, i) => (
            <DayRowItem
              key={r.emp.id}
              row={r}
              now={now}
              first={i === 0}
              place={rowPlace(settings, view, r)}
              onPress={() => onOpen(r)}
            />
          ))}
        </Card>
      )}
    </Sheet>
  );
}

/** The selfies taken with that day's Punch In and Punch Out, fetched only when the day is opened. */
export function SelfieStrip({ empId, date }: { empId: string; date: DateKey }) {
  const [pics, setPics] = useState<DaySelfies | null>(null);
  useEffect(() => {
    let live = true;
    setPics(null);
    void getSelfies(empId, date).then((p) => {
      if (live) setPics(p);
    });
    return () => {
      live = false;
    };
  }, [empId, date]);

  if (!pics || (!pics.in && !pics.out)) return null;
  const items: { label: string; img: string | null }[] = [
    { label: 'Punch In', img: pics.in },
    { label: 'Punch Out', img: pics.out },
  ];
  return (
    <Row gap={12} style={{ marginBottom: 16 }}>
      {items.map((it) => (
        <View key={it.label} style={{ flex: 1 }}>
          <View style={{ aspectRatio: 3 / 4, borderRadius: 16, overflow: 'hidden', backgroundColor: C.line }}>
            {it.img ? (
              <Image
                source={{ uri: `data:image/jpeg;base64,${it.img}` }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
                accessibilityLabel={it.label}
              />
            ) : null}
          </View>
          <Txt small muted center style={{ marginTop: 4 }}>
            {it.label}
          </Txt>
        </View>
      ))}
    </Row>
  );
}

/** What one moment of the day is called, and the colour of its dot. */
function eventLook(e: TimelineEvent): { text: string; color: string } {
  switch (e.kind) {
    case 'in':
      return { text: 'Punch In', color: C.good };
    case 'exit':
      return { text: t('Zone se bahar gaye'), color: C.bad };
    case 'return':
      return { text: t('Wapas aaye ({dur} bahar rahe)', { dur: fmtDur(e.durMin) }), color: C.good };
    default:
      return { text: 'Punch Out', color: C.kadak };
  }
}

/**
 * The day as it happened, top to bottom, and where the phone last was. Shown to the admin when they
 * open someone's day, and to staff for their own.
 */
export function DayTimeline({ att, now, showMap }: { att: Attendance | null; now: number; showMap?: boolean }) {
  const events = dayTimeline(att);
  if (!att || events.length === 0) return null;
  const onDuty = att.outAt == null && att.date === dateKey(now);
  const hasSpot = showMap && att.lastLat != null && att.lastLng != null;
  return (
    <View style={{ marginBottom: 16 }}>
      <H2>{t('Din ka timeline')}</H2>
      {events.map((e, i) => {
        const look = eventLook(e);
        const last = i === events.length - 1;
        return (
          <View key={`${e.kind}-${e.at}`} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 14 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: look.color, marginTop: 6 }} />
              {last ? null : <View style={{ flex: 1, width: 2, backgroundColor: C.line, marginVertical: 2 }} />}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : 12 }}>
              <Txt semi>{look.text}</Txt>
              <Txt small muted>
                {fmtTime(e.at)}
              </Txt>
            </View>
          </View>
        );
      })}
      {att.gapMin > 0 ? (
        <Txt small color={C.warn} style={{ marginTop: 8 }}>
          {t('Location band rahi: kul {dur}', { dur: fmtDur(att.gapMin) })}
        </Txt>
      ) : null}
      {att.mock ? (
        <Txt small semi color={C.bad} style={{ marginTop: 4 }}>
          {t('Nakli (fake) GPS pakda gaya')}
        </Txt>
      ) : null}
      {hasSpot ? (
        <>
          <Gap h={10} />
          <Btn
            label={onDuty ? t('Abhi kahan hain: map mein dekhein') : t('Aakhri location: map mein dekhein')}
            icon="pin"
            kind="soft"
            small
            onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${att.lastLat},${att.lastLng}`)}
            testID="day-map"
          />
          {att.lastSeenAt != null ? (
            <Txt small muted center style={{ marginTop: 4 }}>
              {t('{time} par yahan the', { time: fmtTime(att.lastSeenAt) })}
            </Txt>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

type DayChoice = AdminDayStatus | 'auto';

const CHOICES: { value: AdminDayStatus; tone: Tone }[] = [
  { value: 'present', tone: 'good' },
  { value: 'half', tone: 'warn' },
  { value: 'absent', tone: 'bad' },
  { value: 'leave', tone: 'kesar' },
];

function choiceHint(c: AdminDayStatus): string {
  switch (c) {
    case 'present':
      return t('Poora din');
    case 'half':
      return t('Aadha din');
    case 'absent':
      return t('Chhutti gini jayegi');
    case 'leave':
      return t('Paisa nahi katega');
  }
}

function timeText(ms: number | null): string {
  return ms == null ? '' : toHHMM(minutesOfDay(ms));
}

/** Admin marks one person's day by hand: present, half day, absent or paid leave. Times and a note are optional. */
export function DayEditSheet({
  emp,
  date,
  att,
  settings,
  onClose,
}: {
  emp: Employee;
  date: DateKey;
  att: Attendance | null;
  settings: Settings;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<DayChoice>(att?.adminStatus ?? 'auto');
  const [inText, setInText] = useState(timeText(att?.inAt ?? null));
  const [outText, setOutText] = useState(timeText(att?.outAt ?? null));
  const [note, setNote] = useState(att?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    const inMin = inText.trim() ? parseHHMM(inText) : null;
    const outMin = outText.trim() ? parseHHMM(outText) : null;
    if ((inText.trim() && inMin == null) || (outText.trim() && outMin == null)) {
      setError(t('Time aise likhein: 09:30 ya 18:15 (24 ghante wali ghadi).'));
      return;
    }
    if (outMin != null && inMin == null) {
      setError(t('Punch Out ke saath Punch In ka time bhi likhein.'));
      return;
    }
    if (inMin != null && outMin != null && outMin <= inMin) {
      setError(t('Punch Out ka time Punch In ke baad ka hona chahiye.'));
      return;
    }
    setBusy(true);
    try {
      await adminSetDay(emp, date, {
        adminStatus: status === 'auto' ? null : status,
        inAt: inMin == null ? null : keyToMs(date, Math.floor(inMin / 60), inMin % 60),
        outAt: outMin == null ? null : keyToMs(date, Math.floor(outMin / 60), outMin % 60),
        note: note.trim().slice(0, 200),
      });
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Sheet visible title={emp.name} subtitle={fmtDate(date)} onClose={onClose}>
      <SelfieStrip empId={emp.id} date={date} />
      <DayTimeline att={att} now={Date.now()} showMap />
      <H2>{t('Is din ki attendance')}</H2>
      <Row gap={10} style={{ marginBottom: 10, alignItems: 'stretch' }}>
        {CHOICES.slice(0, 2).map((c) => (
          <Choice
            key={c.value}
            label={statusLabel(c.value)}
            hint={choiceHint(c.value)}
            tone={c.tone}
            on={status === c.value}
            onPress={() => setStatus(c.value)}
            testID={`d-status-${c.value}`}
          />
        ))}
      </Row>
      <Row gap={10} style={{ marginBottom: 10, alignItems: 'stretch' }}>
        {CHOICES.slice(2).map((c) => (
          <Choice
            key={c.value}
            label={statusLabel(c.value)}
            hint={choiceHint(c.value)}
            tone={c.tone}
            on={status === c.value}
            onPress={() => setStatus(c.value)}
            testID={`d-status-${c.value}`}
          />
        ))}
      </Row>
      <Row style={{ marginBottom: 8 }}>
        <Choice
          label={t('Punch ke hisaab se')}
          hint={t('Punch In hua hai to Present, nahi hua to Absent')}
          tone="info"
          on={status === 'auto'}
          onPress={() => setStatus('auto')}
          testID="d-status-auto"
        />
      </Row>
      <Txt small muted style={{ marginBottom: 16 }}>
        {settings.paidLeavePerMonth > 0
          ? t('Absent ka matlab chhutti. Mahine ki pehli {n} chhutti ka paisa nahi katta, uske baad katta hai. "Paid chhutti" inse alag hai: uska paisa kabhi nahi katta.', {
              n: fmtCount(settings.paidLeavePerMonth),
            })
          : t('Har absent par ek din ka paisa katta hai, half day par aadha. "Paid chhutti" ka paisa nahi katta.')}
      </Txt>

      <H2>{t('Time aur note (zaroori nahi)')}</H2>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label={t('Punch In ka time')} value={inText} onChangeText={setInText} placeholder="09:00" keyboardType="numbers-and-punctuation" maxLength={5} testID="d-in" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('Punch Out ka time')} value={outText} onChangeText={setOutText} placeholder="18:00" keyboardType="numbers-and-punctuation" maxLength={5} testID="d-out" />
        </View>
      </Row>
      <Txt small muted style={{ marginTop: -8, marginBottom: 14 }}>
        {t('24 ghante wali ghadi: shaam 6 baje = 18:00')}
      </Txt>
      <Field label={t('Note')} value={note} onChangeText={setNote} placeholder={t('Jaise: phone ghar bhool gaye the')} autoCapitalize="sentences" maxLength={200} />

      {att && att.outs.length > 0 ? (
        <Card>
          <H2>{t('Zone se bahar')}</H2>
          {att.outs.map((o, i) => (
            <Txt key={i} small>
              {o.r != null
                ? t('{from} se {to} tak ({dur})', { from: fmtTime(o.l), to: fmtTime(o.r), dur: fmtDur((o.r - o.l) / MIN_MS) })
                : t('{from} se, wapas nahi aaye', { from: fmtTime(o.l) })}
            </Txt>
          ))}
        </Card>
      ) : null}

      {error ? <Notice tone="bad" text={error} /> : null}
      <Btn label={t('Save karein')} onPress={save} busy={busy} testID="d-save" />
    </Sheet>
  );
}

function shortLabel(c: AdminDayStatus): string {
  switch (c) {
    case 'present':
      return t('Present');
    case 'half':
      return t('Half');
    case 'absent':
      return t('Absent');
    case 'leave':
      return t('Paid chhutti');
  }
}

/** Admin marks everyone's attendance for one day on a single screen. */
export function MarkSheet({ date, rows, onClose }: { date: DateKey; rows: DayRow[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Record<string, AdminDayStatus | null>>(() => {
    const init: Record<string, AdminDayStatus | null> = {};
    for (const r of rows) init[r.emp.id] = r.att?.adminStatus ?? null;
    return init;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changed = rows.filter((r) => (picked[r.emp.id] ?? null) !== (r.att?.adminStatus ?? null));

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await adminMarkDays(
        date,
        changed.map((r) => ({ emp: r.emp, status: picked[r.emp.id] ?? null, hasRecord: !!r.att }))
      );
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  function allPresent() {
    const next = { ...picked };
    // Leave alone anyone who punched IN themselves or already has a marking.
    for (const r of rows) if (r.att?.inAt == null && next[r.emp.id] == null) next[r.emp.id] = 'present';
    setPicked(next);
  }

  return (
    <Sheet visible title={t('Attendance lagayein')} subtitle={fmtDate(date)} onClose={onClose}>
      <Txt muted style={{ marginBottom: 12 }}>
        {t('Jinke paas phone nahi hai ya jo Punch In karna bhool gaye, unki attendance yahan se lagayein. Jise nahi chhedna, use khali rehne dein.')}
      </Txt>
      <Btn label={t('Jinka Punch In nahi hua, sabko Present')} kind="soft" icon="check" onPress={allPresent} testID="mark-all-present" />
      <Gap />
      <Card flush>
        {rows.map((r, i) => {
          const cur = picked[r.emp.id] ?? null;
          return (
            <ListRow key={r.emp.id} first={i === 0}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <Txt semi numberOfLines={1} style={{ flex: 1 }}>
                  {r.emp.name}
                </Txt>
                <Txt small muted>
                  {r.att?.inAt != null ? `Punch In ${fmtTime(r.att.inAt)}` : t('Punch In nahi hua')}
                </Txt>
              </Row>
              <Row gap={6} style={{ alignItems: 'stretch' }}>
                {CHOICES.map((c) => {
                  const on = cur === c.value;
                  return (
                    <Choice
                      key={c.value}
                      compact
                      testID={`mark-${r.emp.name}-${c.value}`}
                      a11yLabel={`${r.emp.name}: ${statusLabel(c.value)}`}
                      label={shortLabel(c.value)}
                      tone={c.tone}
                      on={on}
                      onPress={() => setPicked({ ...picked, [r.emp.id]: on ? null : c.value })}
                    />
                  );
                })}
              </Row>
            </ListRow>
          );
        })}
      </Card>
      {error ? <Notice tone="bad" text={error} /> : null}
      <Btn
        label={changed.length > 0 ? t('Save karein ({n} badlaav)', { n: changed.length }) : t('Save karein')}
        onPress={save}
        busy={busy}
        disabled={changed.length === 0}
        testID="mark-save"
      />
    </Sheet>
  );
}
