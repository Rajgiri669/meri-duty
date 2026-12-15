import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { reducedMotion, Rise, tap, useBreath } from './motion';
import { C, F } from './theme';

// The admin's counter: one small duty dial for each member of staff. A ring all the way round has
// come to work, a half ring is a half day, a dark ring has not come, and a dial that glows is on
// duty right now. Each dial floats a little above the page, on its own soft shadow.
//
// Each dial is drawn on a 60 x 60 grid, with a name under it.

const V = 60;
const R = 24.5;
const LEN = 2 * Math.PI * R;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type Dial = {
  key: string;
  name: string;
  /** How much of the ring is lit: 0, 0.5 or 1. */
  fill: number;
  /** On duty right now: the dial glows. */
  hot: boolean;
  /** A day that is not counted (weekly off, chhutti): the dial stands back. */
  dim: boolean;
  /** Outside the zone right now: a red dot on the rim. */
  alert: boolean;
  /** What a screen reader says. */
  label: string;
};

const Plate = React.memo(function Plate({ k }: { k: number }) {
  return (
    <Svg width={V * k} height={V * k} viewBox={`0 0 ${V} ${V}`}>
      <Defs>
        <RadialGradient id="tokFace" cx="0.36" cy="0.28" r="0.85">
          <Stop offset="0" stopColor="#272C3E" />
          <Stop offset="0.5" stopColor="#131727" />
          <Stop offset="1" stopColor="#07090F" />
        </RadialGradient>
      </Defs>
      <Circle cx={30} cy={30} r={29} fill="url(#tokFace)" />
      <Circle cx={30} cy={30} r={29} fill="none" stroke="#E0BC80" strokeOpacity={0.35} strokeWidth={0.7} />
      <Path d="M9 22A22 22 0 0 1 24 9" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={1.2} strokeLinecap="round" fill="none" />
    </Svg>
  );
});

function OneDial({ dial, k, index, onPress }: { dial: Dial; k: number; index: number; onPress?: () => void }) {
  const level = useRef(new Animated.Value(reducedMotion() ? dial.fill : 0)).current;
  const first = useRef(true);
  const breath = useBreath(4200, dial.hot);

  useEffect(() => {
    const opening = first.current;
    first.current = false;
    if (reducedMotion()) {
      level.setValue(dial.fill);
      return;
    }
    // On opening the rings fill one after another, left to right.
    Animated.timing(level, {
      toValue: dial.fill,
      duration: opening ? 950 : 750,
      delay: opening ? 380 + Math.min(index, 8) * 110 : 0,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [dial.fill, index, level]);

  const size = V * k;

  return (
    <Pressable
      onPress={() => {
        tap('select');
        onPress?.();
      }}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={dial.label}
      style={({ pressed }) => [{ width: size + 14, alignItems: 'center' }, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <View style={{ width: size, height: size, opacity: dial.dim ? 0.5 : 1, alignItems: 'center', justifyContent: 'center' }}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: -size * 0.1,
            width: size * 0.92,
            height: size * 0.3,
            borderRadius: size * 0.15,
            backgroundImage: 'radial-gradient(ellipse, rgba(3,5,10,0.6) 0%, rgba(3,5,10,0.22) 45%, rgba(3,5,10,0) 72%)',
          }}
        />
        {/* the glow of a dial that is on duty */}
        {dial.hot ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 1.7,
              height: size * 1.7,
              borderRadius: size * 0.85,
              backgroundImage:
                'radial-gradient(circle, rgba(224,188,128,0.32) 0%, rgba(224,188,128,0.09) 45%, rgba(224,188,128,0) 70%)',
              opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
            }}
          />
        ) : null}

        <View style={{ width: size, height: size, borderRadius: size / 2, boxShadow: '0px 8px 18px rgba(4,6,12,0.55)' }}>
          <Plate k={k} />
          <Svg width={size} height={size} viewBox={`0 0 ${V} ${V}`} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="tokLit" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FBEBCB" />
                <Stop offset="0.5" stopColor="#E0BC80" />
                <Stop offset="1" stopColor="#B98A3E" />
              </LinearGradient>
            </Defs>
            <Circle cx={30} cy={30} r={R} fill="none" stroke="#FFFFFF" strokeOpacity={0.08} strokeWidth={3} />
            <AnimatedCircle
              cx={30}
              cy={30}
              r={R}
              fill="none"
              stroke="url(#tokLit)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={`${LEN} ${LEN}`}
              strokeDashoffset={level.interpolate({ inputRange: [0, 1], outputRange: [LEN, 0] })}
              transform="rotate(-90 30 30)"
            />
          </Svg>

          <View style={StyleSheet.absoluteFill as object}>
            <Text
              style={{
                fontFamily: F.bold,
                fontSize: Math.round(size * 0.34),
                lineHeight: size,
                textAlign: 'center',
                color: dial.fill > 0 ? '#F6E6C6' : C.creamMuted,
              }}
            >
              {dial.name.trim().charAt(0).toUpperCase()}
            </Text>
          </View>

          {dial.alert ? (
            <View
              style={{
                position: 'absolute',
                right: -1,
                top: -1,
                width: size * 0.26,
                height: size * 0.26,
                borderRadius: size * 0.13,
                backgroundColor: C.bad,
                borderWidth: 1.5,
                borderColor: '#FFFFFF',
              }}
            />
          ) : null}
        </View>
      </View>
      <Text numberOfLines={1} style={[s.name, { opacity: dial.dim ? 0.6 : 1 }]}>
        {dial.name}
      </Text>
    </Pressable>
  );
}

/** The row of dials on its rail. With more dials than fit, the rail can be slid sideways. */
export function DialShelf({ items, onPress }: { items: Dial[]; onPress?: (key: string) => void }) {
  const { width } = useWindowDimensions();
  const room = Math.max(0, width - 2 * EDGE);
  // Few dials are drawn bigger. A row that is a little too long is drawn smaller so that it still
  // fits; when even small dials would not fit, the rail is slid sideways instead.
  const n = items.length;
  const biggest = n <= 3 ? 1.5 : n === 4 ? 1.25 : 1.05;
  const fits = n > 0 ? Math.floor(((room / n - 14) / V) * 100) / 100 : biggest;
  const k = fits >= SMALLEST ? Math.min(biggest, fits) : 0.95;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.content}>
      <View style={[s.block, { minWidth: room }]}>
        <View style={{ flexDirection: 'row' }}>
          {items.map((dial, i) => (
            <Rise key={dial.key} delay={120 + Math.min(i, 8) * 70} from={14} ms={420}>
              <OneDial dial={dial} k={k} index={i} onPress={onPress ? () => onPress(dial.key) : undefined} />
            </Rise>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

/** The page's own side margin: the row of dials reaches past it, to the edges of the screen. */
const EDGE = 18;
/** Dials are not drawn smaller than this to make a row fit. */
const SMALLEST = 0.8;

const s = StyleSheet.create({
  scroll: { marginHorizontal: -EDGE, marginTop: 6 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: EDGE },
  block: { alignItems: 'center', paddingBottom: 2 },
  name: {
    fontFamily: F.med,
    fontSize: 12.5,
    lineHeight: 19,
    color: C.cream,
    marginTop: 9,
    maxWidth: '100%',
    textAlign: 'center',
  },
});
