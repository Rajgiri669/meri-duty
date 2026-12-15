import React from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import type { DayRow, DayStatus } from '../lib/attendance';
import { t } from '../lib/i18n';
import { statusLabel } from '../lib/report';
import { dayNames, dowOfKey, fmtDateShort } from '../lib/time';
import type { DateKey } from '../lib/time';
import { Rise, tap, useBreath } from './motion';
import { C, F } from './theme';

/** A day is a bead: lit from above, with a darker lower edge. Days with nothing to say are bare. */
type Look = { bg: string; fg: string; grad?: string; edge?: string; ring?: string };

function look(status: DayStatus): Look {
  switch (status) {
    case 'present':
      return { bg: C.goodBg, fg: C.good, grad: 'linear-gradient(180deg, #E9F8F0 0%, #C3E8D6 100%)', edge: '#8FCCB2' };
    case 'half':
      return { bg: C.warnBg, fg: C.warn, grad: 'linear-gradient(180deg, #FFF6DC 0%, #F8DD9B 100%)', edge: '#E3BC63' };
    case 'absent':
      return { bg: C.badBg, fg: C.bad, grad: 'linear-gradient(180deg, #FDEDEB 0%, #F6CCC6 100%)', edge: '#E0A39B' };
    case 'leave':
      return { bg: '#FBFCFF', fg: C.ink, ring: C.kesar };
    case 'off':
    case 'holiday':
      return { bg: C.mutedBg, fg: C.muted, grad: 'linear-gradient(180deg, #EFF2FA 0%, #DCE2F0 100%)', edge: '#BFC9E0' };
    case 'waiting':
      return { bg: '#FFFFFF', fg: C.ink, ring: C.chai };
    case 'na':
      return { bg: 'transparent', fg: C.line };
    case 'future':
      return { bg: 'transparent', fg: C.faint };
  }
}

function beadStyle(l: Look) {
  return [
    { backgroundColor: l.bg },
    l.grad ? { backgroundImage: l.grad } : null,
    l.edge ? { borderBottomWidth: 2.5, borderBottomColor: l.edge } : null,
    l.ring ? { borderWidth: 1.5, borderColor: l.ring } : null,
  ];
}

function Key({ status, label }: { status: DayStatus; label: string }) {
  const l = look(status);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={[{ width: 15, height: 15, borderRadius: 7.5 }, ...beadStyle(l), l.edge ? { borderBottomWidth: 1.5 } : null]} />
      <Text style={s.keyText}>{label}</Text>
    </View>
  );
}

/** A slow gold ring around today, so the eye finds it first. */
function TodayHalo() {
  const breath = useBreath(2400);
  return (
    <Animated.View
      style={[
        s.halo,
        {
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.95, 0.35] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] }) }],
        },
      ]}
    />
  );
}

/** A month as a wall calendar: one round bead a day, coloured by what happened that day. */
export function MonthGrid({
  days,
  today,
  onPressDay,
}: {
  days: DayRow[];
  today: DateKey;
  onPressDay?: (row: DayRow) => void;
}) {
  if (days.length === 0) return null;
  const lead = dowOfKey(days[0].date);
  const cells: (DayRow | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (DayRow | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return (
    <View>
      <View style={s.week}>
        {dayNames().map((d) => (
          <Text key={d} style={s.dow}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <Rise key={`${days[0].date}-${wi}`} style={s.week} delay={90 + wi * 55} from={10} ms={380}>
          {week.map((row, di) => {
            if (!row) return <View key={di} style={s.cell} />;
            const l = look(row.status);
            const isToday = row.date === today;
            const can = !!onPressDay && row.status !== 'future' && row.status !== 'na';
            return (
              <Pressable
                key={di}
                style={({ pressed }) => [s.cell, pressed && { transform: [{ scale: 0.9 }] }]}
                disabled={!can}
                onPress={() => {
                  tap('select');
                  onPressDay?.(row);
                }}
                accessibilityRole={can ? 'button' : undefined}
                accessibilityLabel={`${fmtDateShort(row.date)}: ${statusLabel(row.status)}`}
              >
                {isToday ? <TodayHalo /> : null}
                <View style={[s.dot, ...beadStyle(l), isToday ? s.today : null]}>
                  <Text style={[s.num, { color: l.fg }, isToday && { fontFamily: F.bold }]}>
                    {Number(row.date.slice(8))}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Rise>
      ))}
      <View style={s.keys}>
        <Key status="present" label={t('Present')} />
        <Key status="half" label={t('Half day')} />
        <Key status="absent" label={t('Absent')} />
        <Key status="leave" label={t('Paid chhutti')} />
        <Key status="off" label={t('Off')} />
      </View>
    </View>
  );
}

const DOT = 36;

const s = StyleSheet.create({
  week: { flexDirection: 'row' },
  dow: { flex: 1, textAlign: 'center', fontFamily: F.med, fontSize: 12, lineHeight: 20, color: C.muted, marginBottom: 2 },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 3.5 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 2, borderBottomWidth: 2, borderColor: C.kadak, borderBottomColor: C.kadak },
  halo: {
    position: 'absolute',
    width: DOT + 8,
    height: DOT + 8,
    borderRadius: (DOT + 8) / 2,
    borderWidth: 2,
    borderColor: C.kesar,
    pointerEvents: 'none',
  },
  num: { fontFamily: F.semi, fontSize: 14.5, lineHeight: 21 },
  keys: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 10 },
  keyText: { fontFamily: F.reg, fontSize: 13, lineHeight: 20, color: C.muted },
});
