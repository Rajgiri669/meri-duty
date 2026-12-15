// The one card that tells a phone its app is out of date - shown to staff and admin alike, at the
// top of the home screen, and never when the phone already has the newest app.

import React from 'react';
import { Linking } from 'react-native';

import { newAppLink } from '../lib/appUpdate';
import { t } from '../lib/i18n';
import { applyUpdate, installedAppCode, usePendingUpdate } from '../lib/ota';
import type { Settings } from '../lib/types';
import { Btn, Card, Gap, H2, Txt } from './kit';

export function UpdateBar({ settings }: { settings: Settings | null | undefined }) {
  const pending = usePendingUpdate();
  const link = newAppLink(settings, installedAppCode());

  if (link) {
    return (
      <Card tone="warn">
        <H2>{t('Naya app aaya hai')}</H2>
        <Txt muted small>
          {t('Button dabayein, file download hogi, phir "Install" dabayein. Aapka data waise ka waisa rahega.')}
        </Txt>
        <Gap h={10} />
        <Btn label={t('Abhi update karein')} onPress={() => void Linking.openURL(link)} testID="get-new-app" />
      </Card>
    );
  }
  if (pending) {
    return (
      <Card tone="good">
        <H2>{t('App naya ho gaya hai')}</H2>
        <Txt muted small>{t('Ek baar band karke kholne par naya app chalu ho jayega.')}</Txt>
        <Gap h={10} />
        <Btn label={t('Abhi chalu karein')} kind="outline" onPress={() => void applyUpdate()} testID="apply-ota" />
      </Card>
    );
  }
  return null;
}
