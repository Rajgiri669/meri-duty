// The bird's-eye view: every canteen's zone and everyone on duty, on one map.

import React, { useContext, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { watchDay } from '../../data/api';
import { buildDayRows } from '../../lib/attendance';
import { t } from '../../lib/i18n';
import { mapPins, unplaced } from '../../lib/livemap';
import type { PinState } from '../../lib/livemap';
import { siteName } from '../../lib/report';
import { dateKey, fmtTime } from '../../lib/time';
import { SITES, zoneOf } from '../../lib/types';
import type { Attendance, Employee, Settings } from '../../lib/types';
import { Icon } from '../../ui/icons';
import { C, F, FloatingBarSpace, G, Loading, Notice, Screen, SH, Stat, Tray, Txt } from '../../ui/kit';
import { LiveMap } from '../../ui/LiveMap';
import type { MapAsk, MapData } from '../../ui/LiveMap';
import { tap } from '../../ui/motion';
import { SiteSwitch, viewSite } from './shared';
import type { SiteView } from './shared';

const DOT: Record<PinState, string> = { in: C.good, out: C.bad, lost: '#7A849F' };

function stateText(s: PinState): string {
  return s === 'in' ? t('Zone ke andar') : s === 'out' ? t('Zone ke bahar') : t('Location nahi mil rahi');
}

export function AdminMap({
  settings,
  emps,
  now,
  view,
  onView,
  onBack,
}: {
  settings: Settings;
  /** The people of the canteen in view. */
  emps: Employee[];
  now: number;
  view: SiteView;
  onView: (v: SiteView) => void;
  onBack: () => void;
}) {
  const today = dateKey(now);
  const [byEmp, setByEmp] = useState<Record<string, Attendance> | null>(null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState<MapAsk>(null);
  const insets = useSafeAreaInsets();
  const barSpace = useContext(FloatingBarSpace);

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
      <Screen title={t('Map')} onBack={onBack}>
        <Notice tone="bad" text={t('Data nahi aa paaya. Internet check karein.')} />
      </Screen>
    );
  }
  if (!byEmp) return <Loading text={t('Aaj ki attendance aa rahi hai...')} />;

  const rows = buildDayRows(emps, byEmp, today, settings, now);
  const pins = mapPins(rows);
  const waiting = unplaced(rows).length;
  const site = viewSite(view);
  const zones = SITES.filter((n) => site == null || n === site).flatMap((n) => {
    const z = zoneOf(settings, n);
    return z ? [{ name: siteName(settings, n), lat: z.lat, lng: z.lng, radius: z.radius }] : [];
  });
  const count = (s: PinState) => pins.filter((p) => p.state === s).length;

  const data: MapData = {
    zones,
    dots: pins.map((p) => ({
      id: p.id,
      name: p.name,
      letter: p.name.trim().charAt(0).toUpperCase(),
      lat: p.lat,
      lng: p.lng,
      state: p.state,
      note: stateText(p.state),
      when: p.at != null ? t('{time} par yahan the', { time: fmtTime(p.at) }) : '',
    })),
    // Fitted again when a canteen is picked, or when there is something to show where there was nothing.
    fitKey: `${view}:${zones.length}:${pins.length > 0 ? 1 : 0}`,
  };

  return (
    <Screen
      title={t('Map')}
      subtitle={t('Duty par sab staff, ek saath')}
      onBack={onBack}
      scroll={false}
      tray={
        <Tray>
          <Stat value={count('in')} label={t('Zone ke andar')} tone="good" />
          <Stat value={count('out')} label={t('Zone ke bahar')} tone={count('out') > 0 ? 'bad' : undefined} />
          <Stat value={count('lost') + waiting} label={t('Location nahi')} tone={count('lost') + waiting > 0 ? 'warn' : undefined} />
        </Tray>
      }
    >
      <View style={{ flex: 1, paddingBottom: barSpace + insets.bottom }}>
        {/* In a box of its own: a sideways list would otherwise stretch down and squeeze the map. */}
        <View>
          <SiteSwitch settings={settings} value={view} onChange={onView} />
        </View>
        <View style={s.box}>
          {zones.length === 0 && pins.length === 0 ? (
            <View style={s.empty}>
              <Icon name="pin" color={C.faint} size={34} stroke={1.5} />
              <Txt muted center style={{ marginTop: 10 }}>
                {t('Is canteen ki location abhi set nahi hai. Settings mein set karein, tab map dikhega.')}
              </Txt>
            </View>
          ) : (
            <>
              <LiveMap data={data} ask={ask} />
              <Pressable
                onPress={() => {
                  tap('select');
                  setAsk({ kind: 'fit', n: Date.now() });
                }}
                accessibilityRole="button"
                accessibilityLabel={t('Sab ek saath dikhayein')}
                style={({ pressed }) => [s.fit, pressed && { transform: [{ scale: 0.94 }] }]}
                testID="map-fit"
              >
                <Icon name="grid" color={C.kadak} size={20} stroke={2} />
                <Text style={s.fitText}>{t('Sab dikhayein')}</Text>
              </Pressable>
            </>
          )}
        </View>

        {pins.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
            {pins.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  tap('select');
                  setAsk({ kind: 'focus', id: p.id, n: Date.now() });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}: ${stateText(p.state)}`}
                style={({ pressed }) => [s.person, pressed && { transform: [{ translateY: 2 }] }]}
                testID={`map-${p.name}`}
              >
                <View style={[s.personDot, { backgroundColor: DOT[p.state] }]} />
                <Text style={s.personName}>{p.name.trim().split(' ')[0] || p.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Txt small muted center>
            {t('Abhi duty par kisi ki location nahi aayi hai.')}
          </Txt>
        )}
        {waiting > 0 ? (
          <Txt small muted style={{ marginTop: 8 }}>
            {t('{n} staff duty par hain par unki location abhi nahi aayi (purana app, ya abhi Punch In kiya).', { n: waiting })}
          </Txt>
        ) : null}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  box: {
    flex: 1,
    minHeight: 220,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.mutedBg,
    marginBottom: 12,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  // Bottom left: a person's bubble opens upwards, and the map's credit line is bottom right.
  fit: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.gold,
    backgroundImage: G.gold,
    boxShadow: SH.small,
  },
  fitText: { fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: C.kadak },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
  },
  personDot: { width: 12, height: 12, borderRadius: 6 },
  personName: { fontFamily: F.semi, fontSize: 15, lineHeight: 22, color: C.ink },
});
