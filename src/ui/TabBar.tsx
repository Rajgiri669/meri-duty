// The bar along the bottom of the app, floating over the page. A gold coin slides under the open
// section. The admin and the staff both use it; the admin simply has more sections on theirs.

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { Icon } from './icons';
import type { IconName } from './icons';
import { NATIVE, tap } from './motion';
import { C, F, G, SH } from './theme';

export const BAR_HEIGHT = 68;
const PUCK = 54;

export type TabItem<K extends string> = {
  key: K;
  /** Already in the reader's language. */
  label: string;
  icon: IconName;
  /** A red count on the icon: things waiting for an answer. */
  badge?: number;
};

function TabButton({
  icon,
  label,
  on,
  badge,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  on: boolean;
  badge: number;
  onPress: () => void;
  testID: string;
}) {
  const lift = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(lift, { toValue: on ? 1 : 0, speed: 14, bounciness: 10, useNativeDriver: NATIVE }).start();
  }, [lift, on]);
  return (
    <Pressable
      onPress={() => {
        if (!on) tap('select');
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityLabel={badge > 0 ? t('{label}, {n} naye request', { label, n: badge }) : label}
      accessibilityState={{ selected: on }}
      style={s.tab}
      testID={testID}
    >
      <Animated.View
        style={{
          transform: [
            { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -15] }) },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
          ],
        }}
      >
        <Icon name={icon} color={on ? C.kadak : C.creamMuted} size={24} stroke={on ? 2.2 : 1.7} />
        {badge > 0 ? (
          <View style={s.badge}>
            <Text style={s.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </Animated.View>
      <Text style={[s.tabText, on && s.tabTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TabBar<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: TabItem<K>[];
  value: K;
  onChange: (next: K) => void;
}) {
  const insets = useSafeAreaInsets();
  const index = Math.max(
    0,
    tabs.findIndex((item) => item.key === value)
  );
  const [width, setWidth] = useState(0);
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(at, { toValue: index, speed: 13, bounciness: 9, useNativeDriver: NATIVE }).start();
  }, [at, index]);
  const item = width / tabs.length;
  const bottom = Math.max(insets.bottom, 8) + 6;

  return (
    <>
      {/* What scrolls under the bar fades into the page, so that no cut-off line shows beside or below it. */}
      <View style={[s.fog, { height: bottom + BAR_HEIGHT + 16 }]} />
      <View style={[s.barWrap, { bottom }]}>
        <View style={s.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2)} accessibilityRole="tablist">
          {item > 0 ? (
            <Animated.View
              style={[s.puck, { left: item / 2 - PUCK / 2, transform: [{ translateX: Animated.multiply(at, item) }] }]}
            />
          ) : null}
          {tabs.map((it) => (
            <TabButton
              key={it.key}
              icon={it.icon}
              label={it.label}
              on={value === it.key}
              badge={it.badge ?? 0}
              onPress={() => onChange(it.key)}
              testID={`tab-${it.key}`}
            />
          ))}
        </View>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  // The colour is the foot of the page (G.page ends in it), clear at the top and solid lower down.
  fog: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
    backgroundImage: 'linear-gradient(180deg, rgba(238,240,246,0) 0%, rgba(238,240,246,0.9) 34%, #EEF0F6 62%, #EEF0F6 100%)',
  },
  barWrap: { position: 'absolute', left: 14, right: 14 },
  bar: {
    flexDirection: 'row',
    height: BAR_HEIGHT,
    borderRadius: 26,
    backgroundColor: C.kadak,
    backgroundImage: G.bar,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    boxShadow: SH.float,
  },
  puck: {
    position: 'absolute',
    top: -16,
    width: PUCK,
    height: PUCK,
    borderRadius: PUCK / 2,
    backgroundColor: C.kesar,
    backgroundImage: G.gold,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.5)',
    boxShadow: '0px 8px 20px rgba(201,154,78,0.45)',
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8, paddingTop: 12, gap: 5, paddingHorizontal: 2 },
  tabText: { fontFamily: F.med, fontSize: 12.5, lineHeight: 18, color: C.creamMuted },
  tabTextOn: { fontFamily: F.bold, color: C.cream },
  badge: {
    position: 'absolute',
    top: -7,
    right: -13,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.bad,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontFamily: F.bold, color: '#FFFFFF', fontSize: 11.5, lineHeight: 16 },
});
