// "Aur": the sections that do not fit on the bar along the bottom.

import React from 'react';
import { Pressable, View } from 'react-native';

import { t } from '../../lib/i18n';
import { Icon } from '../../ui/icons';
import type { IconName } from '../../ui/icons';
import { C, Card, G, Screen, SH, Txt } from '../../ui/kit';
import type { Section } from './AdminDashboard';

const ITEMS: { to: Section; icon: IconName }[] = [
  { to: 'map', icon: 'pin' },
  { to: 'tasks', icon: 'edit' },
  { to: 'report', icon: 'report' },
  { to: 'staff', icon: 'people' },
  { to: 'settings', icon: 'settings' },
];

export function AdminMore({ onGo, counts }: { onGo: (to: Section) => void; counts: Partial<Record<Section, number>> }) {
  const label = (to: Section): [string, string] =>
    to === 'map'
      ? [t('Map'), t('Duty par sab staff, ek saath')]
      : to === 'tasks'
        ? [t('Task'), t('Staff ko kaam dena')]
      : to === 'report'
        ? [t('Report'), t('Roz ki attendance, WhatsApp par')]
        : to === 'staff'
          ? [t('Staff'), t('Log, unki details, naye request')]
          : [t('Settings'), t('Canteen, timing, niyam')];
  return (
    <Screen title={t('Aur')} subtitle={t('Baaki sab kuch')}>
      <Card flush>
        {ITEMS.map((it, i) => {
          const [name, note] = label(it.to);
          const n = counts[it.to] ?? 0;
          return (
            <Pressable
              key={it.to}
              onPress={() => onGo(it.to)}
              accessibilityRole="button"
              accessibilityLabel={name}
              testID={`more-${it.to}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 14,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: C.line,
              }}
            >
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: C.gold,
                  backgroundImage: G.gold,
                  boxShadow: SH.small,
                }}
              >
                <Icon name={it.icon} color={C.kadak} size={24} stroke={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt semi style={{ fontSize: 17 }}>
                  {name}
                </Txt>
                <Txt small muted>
                  {note}
                </Txt>
              </View>
              {n > 0 ? (
                <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: C.bad, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt small bold color="#FFFFFF">
                    {n}
                  </Txt>
                </View>
              ) : null}
              <Icon name="chevRight" color={C.faint} size={20} />
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}
