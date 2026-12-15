import Constants from 'expo-constants';
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { changeAdminLogin, errorText, logout, saveSettings } from '../../data/api';
import { canShareApp, safeApkUrl } from '../../lib/appUpdate';
import { installedAppCode } from '../../lib/ota';
import { t, tk } from '../../lib/i18n';
import { dayNames, dmyToKey, fmtDate, parseHHMM } from '../../lib/time';
import { distanceM } from '../../lib/geo';
import { siteName } from '../../lib/report';
import { cleanMobile } from '../../lib/types';
import { SITES, ZONE_KEYS, zoneOf } from '../../lib/types';
import type { PayMode, Settings, SiteNames, SiteNo, SiteShifts } from '../../lib/types';
import { cancelDailyReport } from '../../push';
import type { RegisterResult } from '../../push';
import { getFix } from '../../tracking/location';
import { Icon } from '../../ui/icons';
import { Btn, C, Card, Chips, confirm, Field, Gap, H2, Notice, notify, Row, Rule, Screen, Txt } from '../../ui/kit';
import type { Tone } from '../../ui/kit';
import { LangSwitch } from '../../ui/lang';

const RADII = [50, 75, 100, 150, 200];
const GRACE = [0, 5, 10, 15, 30];
const HALF = [0, 3, 4, 5, 6];
const FREE_LEAVE = [0, 1, 2, 3, 4];

const PUSH_TEXT: Record<string, string> = {
  web: tk('Notification sirf phone wale app mein aate hain, browser mein nahi.'),
  denied: tk("Is phone par notification ki permission band hai. Phone ki Settings mein is app ke Notifications 'Allow' karein."),
  'not-set-up': tk('Notification ka setup abhi baaki hai (app banate samay hota hai).'),
  failed: tk('Notification chalu nahi ho paaya. Internet check karke dobara try karein.'),
};

type Msg = { tone: Tone; text: string };

/** Admin's settings: where the cafe is, timing, leave rules, holidays, WhatsApp, language, sign out. */
export function AdminSettings({
  settings,
  email,
  push,
  onRetryPush,
  onBack,
}: {
  settings: Settings;
  email: string;
  push: RegisterResult | null;
  onRetryPush: () => void;
  onBack: () => void;
}) {
  const version = Constants.expoConfig?.version;
  return (
    <Screen title={t('Settings')} subtitle={settings.canteenName} onBack={onBack}>
      <Zones settings={settings} />
      <TimingCard settings={settings} />
      <HolidayCard settings={settings} />
      <WhatsAppCard settings={settings} />
      <NewAppCard settings={settings} />

      <Card>
        <H2>{t('Notification')}</H2>
        {push == null ? (
          <Txt muted>{t('Check ho raha hai...')}</Txt>
        ) : push.ok ? (
          <Notice tone="good" text={t('Chalu hai. Staff ke aane, jaane aur zone se bahar jaane par is phone par notification aayega.')} />
        ) : (
          <>
            <Notice tone="warn" text={t(PUSH_TEXT[push.reason] ?? PUSH_TEXT.failed)} />
            {Platform.OS !== 'web' ? <Btn label={t('Dobara try karein')} onPress={onRetryPush} kind="outline" /> : null}
          </>
        )}
      </Card>

      <Card>
        <H2>{t('Bhasha')}</H2>
        <LangSwitch style={{ marginBottom: 8 }} />
        <Txt small muted>
          {t('Ye sirf is phone ki bhasha hai. Staff apne phone mein apni bhasha khud chun sakte hain.')}
        </Txt>
      </Card>

      <PayModeCard settings={settings} />

      {settings.payMode === 'day' ? null : (
      <Card>
        <H2>{t('Chhutti ka hisaab')}</H2>
        <Txt small muted>
          {settings.paidLeavePerMonth > 0
            ? t('Ek din ki salary = mahine ki salary ÷ mahine ke din. Mahine mein {n} din ki chhutti ka paisa nahi katta; usse zyada chhutti par har din ka paisa katta hai. Half day aadhi chhutti gina jata hai.', { n: settings.paidLeavePerMonth })
            : t('Ek din ki salary = mahine ki salary ÷ mahine ke din. Har absent par ek din ka paisa katta hai, half day par aadha.')}
        </Txt>
        <Txt small muted style={{ marginTop: 6 }}>
          {t('Hafte ki chhutti, chhutti ke din (tyohaar) aur "Paid chhutti" ka paisa kabhi nahi katta. Kaam shuru karne se pehle ke din nahi gine jaate.')}
        </Txt>
      </Card>
      )}

      <Card>
        <H2>{t('Admin account')}</H2>
        <Txt muted style={{ marginBottom: 10 }}>
          {email}
        </Txt>
        <LoginChange email={email} />
        <Btn
          label={t('Logout')}
          icon="logout"
          kind="outline"
          onPress={async () => {
            if (await confirm(t('Logout karein?'), t('Dobara dekhne ke liye email aur password se login karna hoga.'))) {
              await cancelDailyReport();
              await logout();
            }
          }}
          testID="logout"
        />
      </Card>
      {version ? (
        <Txt small muted center>
          {t('App version {v}', { v: version })}
        </Txt>
      ) : null}
      <Gap />
    </Screen>
  );
}

/** The admin changes their own login email and/or password, after typing the current password. */
function LoginChange({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  if (!open) {
    return (
      <>
        {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
        <Btn
          label={t('Email ya password badlein')}
          kind="soft"
          onPress={() => {
            setMsg(null);
            setOpen(true);
          }}
          testID="login-change"
        />
        <Gap />
      </>
    );
  }

  async function save() {
    setMsg(null);
    const mail = newEmail.trim();
    const changeMail = !!mail && mail.toLowerCase() !== email.trim().toLowerCase();
    if (!current) {
      setMsg({ tone: 'bad', text: t('Abhi wala password likhein.') });
      return;
    }
    if (!changeMail && !pass) {
      setMsg({ tone: 'bad', text: t('Naya email ya naya password, jo badalna hai wo likhein.') });
      return;
    }
    if (pass && pass.length < 6) {
      setMsg({ tone: 'bad', text: t('Password kam se kam 6 letter ka rakhein.') });
      return;
    }
    if (pass && pass !== pass2) {
      setMsg({ tone: 'bad', text: t('Dono baar naya password same hona chahiye.') });
      return;
    }
    setBusy(true);
    try {
      const r = await changeAdminLogin(current, { email: changeMail ? mail : undefined, password: pass || undefined });
      const parts: string[] = [];
      if (r.passwordChanged) parts.push(t('Password badal gaya. Agli baar naye password se login karein.'));
      if (r.emailSent) {
        parts.push(
          t('{email} par ek link bheja hai. Us link ko kholte hi login email badal jayega, aur app ek baar logout ho jayega. Phir naye email se login karein. Link khulne tak purana email hi chalega. Email na dikhe to Spam folder bhi dekhein.', { email: mail })
        );
      }
      setCurrent('');
      setNewEmail('');
      setPass('');
      setPass2('');
      setOpen(false);
      setMsg({ tone: 'good', text: parts.join('\n\n') });
    } catch (e: any) {
      const code = String(e?.code ?? e?.message ?? '');
      if (code.includes('invalid-credential') || code.includes('wrong-password')) {
        setMsg({ tone: 'bad', text: t('Abhi wala password galat hai.') });
      } else if (code.includes('email-already-in-use')) {
        setMsg({ tone: 'bad', text: t('Is email se pehle se ek account hai. Koi doosra email likhein.') });
      } else {
        setMsg({ tone: 'bad', text: errorText(e) });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field label={t('Abhi wala password')} value={current} onChangeText={setCurrent} secure testID="lc-current" />
      <Field
        label={t('Naya email')}
        value={newEmail}
        onChangeText={setNewEmail}
        keyboardType="email-address"
        placeholder="aapka@email.com"
        hint={t('Email nahi badalna to khali chhod dein.')}
        testID="lc-email"
      />
      <Field
        label={t('Naya password')}
        value={pass}
        onChangeText={setPass}
        secure
        hint={t('Password nahi badalna to khali chhod dein.')}
        testID="lc-pass"
      />
      {pass ? <Field label={t('Naya password dobara likhein')} value={pass2} onChangeText={setPass2} secure testID="lc-pass2" /> : null}
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Row>
        <View style={{ flex: 1 }}>
          <Btn
            label={t('Rehne dein')}
            kind="outline"
            onPress={() => {
              setOpen(false);
              setMsg(null);
              setCurrent('');
              setNewEmail('');
              setPass('');
              setPass2('');
            }}
          />
        </View>
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          <Btn label={t('Badlein')} onPress={() => void save()} busy={busy} testID="lc-save" />
        </View>
      </Row>
      <Gap />
    </>
  );
}

/** Where the two canteens are, and what they are called. */
function Zones({ settings }: { settings: Settings }) {
  return (
    <>
      {SITES.map((n) => (
        <ZoneCard key={n} settings={settings} site={n} />
      ))}
    </>
  );
}

function ZoneCard({ settings, site }: { settings: Settings; site: SiteNo }) {
  const key = ZONE_KEYS[site - 1];
  const zone = settings[key];
  const savedName = settings.siteNames[site - 1];
  const [radius, setRadius] = useState(zone?.radius ?? 100);
  const [name, setName] = useState(savedName);
  const saved = settings.siteShifts[site - 1];
  const [start, setStart] = useState(saved.start);
  const [end, setEnd] = useState(saved.end);
  const [timeBusy, setTimeBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  const savedRadius = zone?.radius;
  useEffect(() => {
    if (savedRadius != null) setRadius(savedRadius);
  }, [savedRadius]);
  useEffect(() => {
    setName(savedName);
  }, [savedName]);
  useEffect(() => {
    setStart(saved.start);
    setEnd(saved.end);
  }, [saved.start, saved.end]);

  async function saveTime() {
    setMsg(null);
    const bad = (v: string) => v.trim() !== '' && parseHHMM(v) == null;
    if (bad(start) || bad(end)) {
      setMsg({ tone: 'bad', text: t('Time aise likhein: 09:00 ya 18:30.') });
      return;
    }
    setTimeBusy(true);
    try {
      const all: SiteShifts = [...settings.siteShifts] as SiteShifts;
      all[site - 1] = { start: start.trim(), end: end.trim() };
      await saveSettings({ siteShifts: all });
      setMsg({ tone: 'good', text: t('Time save ho gaya. Is canteen ke sab staff par yahi time lagega.') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setTimeBusy(false);
    }
  }

  async function setHere() {
    setMsg(null);
    if (zone) {
      const yes = await confirm(
        t('Location badlein?'),
        t('{place} ki location aapki abhi ki jagah par set ho jayegi. Ye tabhi karein jab aap {place} ke andar khade hon.', { place: savedName }),
        t('Haan, yahin hai')
      );
      if (!yes) return;
    }
    setBusy(true);
    try {
      const got = await getFix();
      if (!got.ok) {
        setMsg({
          tone: 'bad',
          text:
            got.reason === 'permission'
              ? t("Location ki permission nahi mili. Phone ki Settings mein is app ke liye Location 'Allow' karein.")
              : got.reason === 'services'
                ? t('Phone ka Location (GPS) band hai. Use chalu karke dobara try karein.')
                : t('Location nahi mil paayi. Khuli jagah par jaakar dobara try karein.'),
        });
        return;
      }
      const acc = Math.round(got.fix.acc ?? 0);
      if (acc > 60) {
        setMsg({
          tone: 'bad',
          text: t('GPS abhi sahi nahi pakad raha ({acc} meter ka difference). Khidki ke paas ya bahar jaakar dobara try karein.', { acc }),
        });
        return;
      }
      // Standing in another canteen by mistake would leave two of them pointing at the same place.
      const clash = SITES.filter((n) => n !== site).find((n) => {
        const other = zoneOf(settings, n);
        return !!other && distanceM(got.fix, other) < other.radius + radius;
      });
      if (clash) {
        setMsg({
          tone: 'bad',
          text: t('Aap abhi {other} mein hain. {place} mein jaakar ye button dabayein.', {
            other: siteName(settings, clash),
            place: savedName,
          }),
        });
        return;
      }
      await saveSettings({ [key]: { lat: got.fix.lat, lng: got.fix.lng, radius } });
      setMsg({ tone: 'good', text: t('Location set ho gayi (GPS ka difference lagbhag {acc} meter).', { acc }) });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function changeRadius(r: number) {
    setRadius(r);
    if (!zone) return;
    try {
      await saveSettings({ [key]: { ...zone, radius: r } });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    }
  }

  async function saveName() {
    setMsg(null);
    if (name.trim().length < 2) {
      setMsg({ tone: 'bad', text: t('Canteen ka naam likhein.') });
      return;
    }
    const names: SiteNames = [...settings.siteNames];
    names[site - 1] = name.trim();
    try {
      await saveSettings({ siteNames: names });
      setMsg({ tone: 'good', text: t('Naam save ho gaya.') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    }
  }

  return (
    <Card>
      <H2>{savedName}</H2>
      <Field
        label={t('Canteen ka naam')}
        value={name}
        onChangeText={setName}
        maxLength={30}
        hint={t('Staff, list aur report mein yahi naam dikhega.')}
        testID={`zone${site}-name`}
      />
      {name.trim() !== savedName ? (
        <>
          <Btn label={t('Naam save karein')} kind="outline" small onPress={() => void saveName()} />
          <Gap h={12} />
        </>
      ) : null}
      {zone ? (
        <Row gap={10} style={{ marginBottom: 12 }}>
          <Icon name="pin" color={C.good} size={22} />
          <Txt semi color={C.good} style={{ flex: 1 }}>
            {t('Location set hai. Area {r} meter ka.', { r: zone.radius })}
          </Txt>
          <Btn
            label={t('Map par dekhein')}
            kind="soft"
            small
            onPress={() =>
              void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${zone.lat},${zone.lng}`).catch(() =>
                notify(t('Map nahi khula'), t('Is phone mein map kholne wala app nahi mila.'))
              )
            }
          />
        </Row>
      ) : (
        <Notice
          tone="warn"
          text={t('Location abhi set nahi hai. {place} ke beech mein khade hokar neeche wala button dabayein.', { place: savedName })}
        />
      )}
      <Rule style={{ marginBottom: 14 }} />
      <Txt semi style={{ marginBottom: 2 }}>
        {t('Is canteen ki duty ka time')}
      </Txt>
      <Txt small muted style={{ marginBottom: 12 }}>
        {t('Is canteen ke sab staff ka Late isi time se ginega. Khali chhodein to sabke liye {start} se {end}.', {
          start: settings.shiftStart,
          end: settings.shiftEnd,
        })}
      </Txt>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Field
            label={t('Aane ka time')}
            value={start}
            onChangeText={setStart}
            placeholder={settings.shiftStart}
            maxLength={5}
            testID={`zone${site}-start`}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label={t('Jaane ka time')}
            value={end}
            onChangeText={setEnd}
            placeholder={settings.shiftEnd}
            maxLength={5}
            testID={`zone${site}-end`}
          />
        </View>
      </Row>
      {start.trim() !== saved.start || end.trim() !== saved.end ? (
        <>
          <Btn label={t('Time save karein')} kind="soft" onPress={() => void saveTime()} busy={timeBusy} testID={`zone${site}-time-save`} />
          <Gap h={14} />
        </>
      ) : null}
      <Rule style={{ marginBottom: 14 }} />
      <Chips
        label={t('Area kitna bada ho')}
        options={RADII.map((r) => ({ value: r, label: `${r} m` }))}
        value={radius}
        onChange={(r) => void changeRadius(r)}
      />
      <Txt small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {t('Building ke andar GPS 20-50 meter idhar-udhar hota hai, isliye 100 meter theek rehta hai. Bahut chhota rakhne par andar baithe log bhi "bahar" dikh sakte hain.')}
      </Txt>
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Btn
        label={
          zone
            ? t('Location dobara set karein (main abhi {place} mein hoon)', { place: savedName })
            : t('Main abhi {place} mein hoon: yahi location set karein', { place: savedName })
        }
        icon="pin"
        onPress={() => void setHere()}
        busy={busy}
        kind={zone ? 'outline' : 'primary'}
        testID={site === 1 ? 'set-zone' : `set-zone${site}`}
      />
    </Card>
  );
}

function TimingCard({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.canteenName);
  const [shift, setShift] = useState(settings.shiftStart);
  const [shiftOff, setShiftOff] = useState(settings.shiftEnd);
  const [grace, setGrace] = useState(settings.lateGraceMin);
  const [half, setHalf] = useState(settings.halfDayHours);
  const [off, setOff] = useState<number[]>(settings.weeklyOff);
  const [free, setFree] = useState(settings.paidLeavePerMonth);
  const [report, setReport] = useState(settings.reportTime);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  async function save() {
    setMsg(null);
    const end = shiftOff.trim();
    if (parseHHMM(shift) == null || parseHHMM(report) == null || (end !== '' && parseHHMM(end) == null)) {
      setMsg({ tone: 'bad', text: t('Time aise likhein: 09:00 ya 22:00 (24 ghante wali ghadi).') });
      return;
    }
    if (end !== '' && parseHHMM(end)! <= parseHHMM(shift)!) {
      setMsg({ tone: 'bad', text: t('Duty khatam hone ka time shuru hone ke baad ka hona chahiye.') });
      return;
    }
    if (name.trim().length < 2) {
      setMsg({ tone: 'bad', text: t('Cafe ka naam likhein.') });
      return;
    }
    setBusy(true);
    try {
      await saveSettings({
        canteenName: name.trim(),
        shiftStart: shift.trim(),
        shiftEnd: end,
        lateGraceMin: grace,
        halfDayHours: half,
        weeklyOff: [...off].sort(),
        paidLeavePerMonth: free,
        reportTime: report.trim(),
      });
      setMsg({ tone: 'good', text: t('Save ho gaya.') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>{t('Timing aur chhutti')}</H2>
      <Field label={t('Cafe ka naam')} value={name} onChangeText={setName} autoCapitalize="words" maxLength={40} testID="s-name" />
      <Field
        label={t('Duty shuru hone ka time')}
        value={shift}
        onChangeText={setShift}
        placeholder="09:00"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        hint={t('24 ghante wali ghadi: subah 9 = 09:00, dopahar 2 = 14:00')}
      />
      <Field
        label={t('Duty khatam hone ka time (Punch Out)')}
        value={shiftOff}
        onChangeText={setShiftOff}
        placeholder="18:00"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        hint={t(
          'Shaam 6 baje = 18:00. Isse pehle Punch Out karne par "Jaldi gaye" dikhta hai, aur is time tak Punch Out na kiya ho to staff ke phone par yaad dilane wala notification aata hai. Na chahiye to khali chhod dein.'
        )}
        testID="s-shift-end"
      />
      <Chips
        label={t('Kitne minute baad late maana jaye')}
        options={GRACE.map((g) => ({ value: g, label: g === 0 ? t('Turant') : `${g} min` }))}
        value={grace}
        onChange={setGrace}
      />
      <Chips
        label={t('Kitne ghante se kam kaam par half day')}
        options={HALF.map((h) => ({ value: h, label: h === 0 ? t('Half day nahi') : t('{h} ghante', { h }) }))}
        value={half}
        onChange={setHalf}
      />
      <Chips
        label={t('Mahine mein kitni chhutti ka paisa nahi katega')}
        options={FREE_LEAVE.map((n) => ({ value: n, label: n === 0 ? t('Koi nahi') : t('{n} din', { n }) }))}
        value={free}
        onChange={setFree}
      />
      <Txt small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {t('Itne din tak ki chhutti par salary poori milegi. Usse zyada chhutti par har din ka paisa katega.')}
      </Txt>
      <Chips
        label={t('Hafte ki chhutti (iska paisa nahi katta)')}
        options={dayNames().map((d, i) => ({ value: i, label: d }))}
        value={off}
        onChange={(d) => setOff(off.includes(d) ? off.filter((x) => x !== d) : [...off, d])}
      />
      <Txt small muted style={{ marginTop: -6, marginBottom: 12 }}>
        {off.length === 0
          ? t('Koi din nahi chuna: cafe hafte ke saaton din khula maana jayega.')
          : t('Chune hue din sabki chhutti rahegi aur wo upar wali chhutti mein nahi gine jayenge.')}
      </Txt>
      <Field
        label={t('Roz ki report ka notification kab aaye')}
        value={report}
        onChangeText={setReport}
        placeholder="22:00"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        hint={t('Raat 10 baje = 22:00')}
      />
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Btn label={t('Save karein')} onPress={() => void save()} busy={busy} testID="save-timing" />
    </Card>
  );
}

function HolidayCard({ settings }: { settings: Settings }) {
  const holidays = [...settings.holidays].sort();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add() {
    setError(null);
    const key = dmyToKey(text);
    if (!key) {
      setError(t('Date aise likhein: 25-12-2026'));
      return;
    }
    if (holidays.includes(key)) {
      setError(t('Ye din pehle se list mein hai.'));
      return;
    }
    setBusy(true);
    try {
      await saveSettings({ holidays: [...holidays, key].sort() });
      setText('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(key: string) {
    const yes = await confirm(
      t('Ye chhutti hatayein?'),
      t('{date} phir se kaam ka din ban jayega. Us din jo nahi aaye the, unki chhutti gini jayegi.', { date: fmtDate(key) }),
      t('Haan, hatayein')
    );
    if (!yes) return;
    try {
      await saveSettings({ holidays: holidays.filter((h) => h !== key) });
    } catch (e) {
      notify(t('Nahi ho paaya'), errorText(e));
    }
  }

  return (
    <Card>
      <H2>{t('Chhutti ke din (tyohaar)')}</H2>
      <Txt small muted style={{ marginBottom: 12 }}>
        {t('Jis din cafe band rahega (Holi, Diwali...), wo din yahan jodein. Us din ka paisa kisi ka nahi katega.')}
      </Txt>
      {holidays.length > 0 ? (
        <>
          {holidays.map((h) => (
            <Row key={h} style={{ justifyContent: 'space-between', minHeight: 44 }}>
              <Txt semi style={{ flex: 1 }}>
                {fmtDate(h)}
              </Txt>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('{date} ki chhutti hatayein', { date: fmtDate(h) })}
                hitSlop={8}
                onPress={() => void remove(h)}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                testID={`holiday-remove-${h}`}
              >
                <Icon name="close" color={C.muted} size={20} />
              </Pressable>
            </Row>
          ))}
          <Rule style={{ marginTop: 4, marginBottom: 12 }} />
        </>
      ) : null}
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field
            label={t('Date (din-mahina-saal)')}
            value={text}
            onChangeText={setText}
            placeholder="25-12-2026"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            error={error}
            testID="holiday-date"
          />
        </View>
        <Btn label={t('Jodein')} icon="plus" kind="soft" onPress={() => void add()} busy={busy} style={{ marginTop: 27 }} testID="holiday-add" />
      </Row>
    </Card>
  );
}

/**
 * Spreading a new app file. The admin installs it first, so theirs is the phone that knows a newer
 * one exists: they paste its link once here, and every older phone then offers the download itself.
 */
function NewAppCard({ settings }: { settings: Settings }) {
  const installed = installedAppCode();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  // A browser has no app file, so there is nothing to hand out.
  if (installed <= 0) return null;

  async function send() {
    const link = safeApkUrl(url);
    if (!link) {
      setMsg({ tone: 'bad', text: t('App ka link daalein. Wo "https" se shuru hota hai.') });
      return;
    }
    setBusy(true);
    try {
      await saveSettings({ newAppCode: installed, newAppUrl: link });
      setUrl('');
      setMsg({ tone: 'good', text: t('Ho gaya. Ab purane app wale phone mein update ka button dikhega.') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>{t('Naya app sabko bhejein')}</H2>
      {canShareApp(settings, installed) ? (
        <>
          <Txt small muted style={{ marginBottom: 12 }}>
            {t('Aapke phone ka app sabse naya hai. Uska link yahan daal dein - phir kisi ko link bhejna nahi padega.')}
          </Txt>
          <Field
            label={t('App ka link')}
            value={url}
            onChangeText={setUrl}
            placeholder="https://..."
            autoCapitalize="none"
            testID="new-app-url"
          />
          {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
          <Btn label={t('Sabko bhejein')} kind="soft" onPress={() => void send()} busy={busy} testID="new-app-send" />
        </>
      ) : (
        <>
          {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
          <Notice tone="good" text={t('Jin phone mein purana app hai, unhe update ka button dikh raha hai.')} />
          <Txt small muted style={{ marginTop: 10 }}>
            {t('Chhote badlav apne aap aa jaate hain. App ki nayi file sirf bade badlav par banti hai.')}
          </Txt>
        </>
      )}
    </Card>
  );
}

/** Monthly salary, or a daily wage. The choice changes everybody's pay, so it says what it will do. */
function PayModeCard({ settings }: { settings: Settings }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  async function pick(mode: PayMode) {
    if (mode === settings.payMode) return;
    const ok = await confirm(
      mode === 'day' ? t('Roz ke hisaab se salary?') : t('Mahine ke hisaab se salary?'),
      mode === 'day'
        ? t('Sirf aaye hue din ki salary banegi. Hafte ki chhutti, tyohaar aur na aaye din ka paisa nahi milega. Is mahine ka hisaab bhi isi tarah banega.')
        : t('Poore mahine ki salary banegi aur sirf zyada chhutti par paisa katega. Is mahine ka hisaab bhi isi tarah banega.')
    );
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      await saveSettings({ payMode: mode });
      setMsg({ tone: 'good', text: t('Save ho gaya.') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>{t('Salary ka hisaab')}</H2>
      <Chips
        options={[
          { value: 'month' as PayMode, label: t('Mahine ka') },
          { value: 'day' as PayMode, label: t('Roz ka') },
        ]}
        value={settings.payMode}
        onChange={(v) => void pick(v)}
      />
      <Txt small muted>
        {settings.payMode === 'day'
          ? t('Roz ka: jitne din aaye, utne din ki salary. Ek din ki salary = mahine ki salary ÷ mahine ke din. Half day aadha. Na aaye to us din ka paisa nahi. Hafte ki chhutti aur tyohaar ka bhi paisa nahi, kyunki wo din kaam nahi hua. "Paisa na kate" wali chhutti ka paisa milta hai.')
          : t('Mahine ka: poori salary milti hai. Mahine mein kuch din ki chhutti ka paisa nahi katta, usse zyada chhutti par har din ka paisa katta hai. Hafte ki chhutti aur tyohaar ka paisa kabhi nahi katta.')}
      </Txt>
      {busy ? (
        <Txt small muted style={{ marginTop: 8 }}>
          {t('Save ho raha hai...')}
        </Txt>
      ) : null}
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
    </Card>
  );
}

function WhatsAppCard({ settings }: { settings: Settings }) {
  const [num, setNum] = useState(settings.reportWhatsApp);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  async function save() {
    setMsg(null);
    const typed = num.trim();
    const clean = typed ? cleanMobile(typed) : '';
    if (clean == null) {
      setMsg({ tone: 'bad', text: t('10 digit ka mobile number likhein, jaise 9876543210. Group mein bhejna ho to khali chhod dein.') });
      return;
    }
    setBusy(true);
    try {
      await saveSettings({ reportWhatsApp: clean });
      setNum(clean);
      setMsg({
        tone: 'good',
        text: clean
          ? t('Save ho gaya. Report {num} ki WhatsApp chat mein khulegi.', { num: clean })
          : t('Save ho gaya. WhatsApp har baar poochhega ki report kise bhejni hai.'),
      });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>{t('Report WhatsApp par')}</H2>
      <Txt small muted style={{ marginBottom: 12 }}>
        {t('Roz {time} baje "report taiyaar hai" ka notification aayega. Us par dabate hi WhatsApp khulega aur poori report likhi hui milegi; aapko bas Send dabana hai.', { time: settings.reportTime })}
      </Txt>
      <Field
        label={t('Kis number par bhejni hai')}
        value={num}
        onChangeText={setNum}
        placeholder="9876543210"
        keyboardType="phone-pad"
        maxLength={14}
        hint={t('Khali chhodein to WhatsApp khud poochhega kise bhejna hai. Group mein bhejne ke liye khali hi rakhein.')}
        testID="wa-number"
      />
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Btn label={t('Number save karein')} kind="soft" onPress={() => void save()} busy={busy} testID="wa-save" />
    </Card>
  );
}
