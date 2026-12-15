// The phone settings the zone tracker cannot work without, as buttons on the staff member's own
// screen. Android will not let an app grant these for itself, so the most the app can do is put the
// phone's own question one tap away - and refuse to punch anyone in until it is answered.

import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { USE_EMULATOR } from '../config';
import { t } from '../lib/i18n';
import { askAlwaysPermission, hasAlwaysPermission, servicesOn } from '../tracking/location';
import { batteryStepDone, openBatterySetting, openLocationSetting } from '../tracking/phoneSetup';
import { Btn, Card, Gap, H2 } from '../ui/kit';

/** Browser-only: a computer has none of these settings, so the card is shown as a phone would. */
const PREVIEW = Platform.OS === 'web' && USE_EMULATOR;

/** Shows only what is still missing, and nothing at all once the phone is set. */
export function PhoneReadyCard() {
  const [always, setAlways] = useState(PREVIEW ? false : true);
  const [gps, setGps] = useState(true);
  const [battery, setBattery] = useState(PREVIEW ? false : true);
  const [busy, setBusy] = useState<string | null>(null);

  const check = useCallback(() => {
    if (PREVIEW) return;
    void hasAlwaysPermission()
      .then(setAlways)
      .catch(() => {});
    void servicesOn()
      .then(setGps)
      .catch(() => {});
    void batteryStepDone()
      .then(setBattery)
      .catch(() => {});
  }, []);

  // Each of these is answered on a different settings screen, so they are asked again every time the
  // staff member comes back to the app.
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  if (Platform.OS !== 'android' && !PREVIEW) return null;

  const steps = [
    { key: 'gps', done: gps, label: t('Location chalu karein'), run: openLocationSetting },
    { key: 'always', done: always, label: t('Location hamesha allow karein'), run: askAlwaysPermission },
    { key: 'battery', done: battery, label: t('Battery: app ko chalne dein'), run: openBatterySetting },
  ];
  const pending = steps.filter((s) => !s.done);
  if (pending.length === 0) return null;

  async function run(step: (typeof steps)[number]) {
    setBusy(step.key);
    try {
      await step.run();
    } catch {
      // The phone refused to open that screen; the staff member can still do it by hand.
    } finally {
      setBusy(null);
      check();
    }
  }

  return (
    <Card tone="warn">
      <H2>{t('Ek baar allow kar dein')}</H2>
      {pending.map((step, i) => (
        <React.Fragment key={step.key}>
          {i > 0 ? <Gap h={10} /> : null}
          <Btn label={step.label} onPress={() => void run(step)} busy={busy === step.key} testID={`ready-${step.key}`} />
        </React.Fragment>
      ))}
    </Card>
  );
}
