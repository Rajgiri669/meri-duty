import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G as SvgG, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { NATIVE, reducedMotion, tap, useBreath } from './motion';
import { C, F, SH } from './theme';

// The one object this app is built around: the duty lens. A disc of black glass with a thin
// champagne ring around it and an eye inside: duty chalu hai, to tum nazar mein ho. Off duty the
// lens is dark and the eye rests shut. Punch in and the ring draws itself once round, the eye
// opens, looks about and blinks. At the end the ring closes and a tick sits on the glass.
//
// Everything is drawn on a 120 x 120 grid, the middle of the lens at (60, 60).

type Tilt = { x: Animated.Value; y: Animated.Value };

export type DialState = 'empty' | 'full' | 'done';

const V = 120;
const R_RING = 52;
const C_RING = 2 * Math.PI * R_RING;
/** The shape of the eye: one almond, drawn from corner to corner and back. */
const EYE = 'M25 60C25 60 39 41 60 41C81 41 95 60 95 60C95 60 81 79 60 79C39 79 25 60 25 60Z';
/** How far the look wanders from the middle. */
const LOOK = 8;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedG = Animated.createAnimatedComponent(SvgG);

/** The black glass the eye sits behind, and the hairline of champagne around its edge. */
const Glass = React.memo(function Glass({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${V} ${V}`}>
      <Defs>
        <RadialGradient id="lensBody" cx="0.36" cy="0.26" r="0.85">
          <Stop offset="0" stopColor="#272C3E" />
          <Stop offset="0.45" stopColor="#14182A" />
          <Stop offset="1" stopColor="#07090F" />
        </RadialGradient>
        <LinearGradient id="lensRim" x1="0.1" y1="0" x2="0.9" y2="1">
          <Stop offset="0" stopColor="#F3E0BC" />
          <Stop offset="0.35" stopColor="#C79A4E" />
          <Stop offset="0.62" stopColor="#6B5222" />
          <Stop offset="1" stopColor="#E3C68E" />
        </LinearGradient>
        <LinearGradient id="lensSheen" x1="0" y1="0" x2="0.4" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.16} />
          <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0.03} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>

      <Circle cx={60} cy={60} r={58.4} fill="url(#lensBody)" />
      <Circle cx={60} cy={60} r={58.4} fill="none" stroke="url(#lensRim)" strokeWidth={1.4} />
      {/* the light lying across the top of the glass */}
      <Path d="M60 1.6A58.4 58.4 0 0 0 1.6 60C1.6 42 28 14 60 9.5C78 7 60 1.6 60 1.6Z" fill="url(#lensSheen)" />
    </Svg>
  );
});

/**
 * The eye on the glass: the dark of it, the ring of champagne, the bright middle and the light
 * sitting on it. It looks where `look` says, so it can wander on its own and lean with the phone.
 */
function Eye({ size, lit, look }: { size: number; lit: boolean; look: Animated.AnimatedNode }) {
  const line = lit ? '#F0D6A6' : '#6E7488';
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${V} ${V}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="eyeWell" cx="0.4" cy="0.3" r="0.9">
          <Stop offset="0" stopColor="#1B2033" />
          <Stop offset="1" stopColor="#05070D" />
        </RadialGradient>
        <RadialGradient id="eyeIris" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={lit ? '#FFEFCE' : '#868EA6'} stopOpacity={0.9} />
          <Stop offset="0.42" stopColor={lit ? '#DDB163' : '#4E5670'} stopOpacity={0.5} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
        <ClipPath id="eyeHole">
          <Path d={EYE} />
        </ClipPath>
      </Defs>

      <SvgG clipPath="url(#eyeHole)">
        <Path d={EYE} fill="url(#eyeWell)" />
        <AnimatedG x={look as unknown as number}>
          <Circle cx={60} cy={60} r={17.5} fill="url(#eyeIris)" />
          <Circle cx={60} cy={60} r={13} fill="none" stroke={lit ? '#FFE6B4' : '#79819B'} strokeOpacity={0.9} strokeWidth={1.5} />
          <Circle cx={60} cy={60} r={8.4} fill="none" stroke={lit ? '#E8C182' : '#5F6880'} strokeOpacity={0.55} strokeWidth={0.9} />
          <Circle cx={60} cy={60} r={5.4} fill="#04060C" />
          <Circle cx={55.8} cy={55.4} r={2.7} fill="#FFFFFF" fillOpacity={0.92} />
          <Circle cx={64.6} cy={64.4} r={1.3} fill="#FFFFFF" fillOpacity={0.35} />
        </AnimatedG>
      </SvgG>

      <Path d={EYE} fill="none" stroke={line} strokeOpacity={lit ? 0.95 : 0.5} strokeWidth={1.7} strokeLinejoin="round" />
      <Path d="M29 56.5C36.5 47.5 47 43.5 60 43.5" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={1.2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** The ring of light that closes around the lens as the duty runs. */
function Ring({ size, level }: { size: number; level: Animated.Value }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${V} ${V}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="ringLit" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FBEBCB" />
          <Stop offset="0.45" stopColor="#E0BC80" />
          <Stop offset="1" stopColor="#B98A3E" />
        </LinearGradient>
      </Defs>
      <Circle cx={60} cy={60} r={R_RING} fill="none" stroke="#FFFFFF" strokeOpacity={0.07} strokeWidth={4.4} />
      <AnimatedCircle
        cx={60}
        cy={60}
        r={R_RING}
        fill="none"
        stroke="url(#ringLit)"
        strokeWidth={4.4}
        strokeLinecap="round"
        strokeDasharray={`${C_RING} ${C_RING}`}
        strokeDashoffset={level.interpolate({ inputRange: [0, 1], outputRange: [C_RING, 0] })}
        transform="rotate(-90 60 60)"
      />
    </Svg>
  );
}

/**
 * The duty lens. `empty`: nothing yet today. `full`: on duty, the ring is closed and the eye is
 * watching. `done`: the day is finished, a tick sits on the glass. `sweep` draws the ring once
 * when it first appears, and `tilt` (see useTilt) lets it lean as the phone leans.
 */
export function DialScene({
  state,
  size = 250,
  sweep,
  tilt,
}: {
  state: DialState;
  size?: number;
  sweep?: boolean;
  tilt?: Tilt;
}) {
  const lit = state !== 'empty';
  const awake = state === 'full';
  const target = lit ? 1 : 0;

  const level = useRef(new Animated.Value(sweep ? 0 : target)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(state === 'done' ? 1 : 0)).current;
  const still = useRef(new Animated.Value(0)).current;
  const before = useRef<DialState | null>(null);
  const breath = useBreath(4600, awake);
  // Where the eye is looking, and how shut it is.
  const wander = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const was = before.current;
    before.current = state;
    const first = was === null;
    if (reducedMotion()) {
      level.setValue(target);
      tick.setValue(state === 'done' ? 1 : 0);
      return;
    }
    if (!first || sweep) {
      Animated.timing(level, {
        toValue: target,
        duration: target ? 1250 : 850,
        delay: first ? 380 : 0,
        easing: target ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }
    if (!first) {
      burst.setValue(0);
      Animated.timing(burst, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();
    }
    Animated.spring(tick, { toValue: state === 'done' ? 1 : 0, speed: 9, bounciness: 12, useNativeDriver: NATIVE }).start();
  }, [state, target, sweep, level, burst, tick]);

  // While the duty runs the eye keeps watch: it looks slowly about and blinks every few seconds.
  useEffect(() => {
    if (reducedMotion() || !awake) {
      wander.setValue(0);
      blink.setValue(0);
      return;
    }
    const to = (v: number, ms: number) =>
      Animated.timing(wander, { toValue: v, duration: ms, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    const shut = (ms: number) => Animated.timing(blink, { toValue: 1, duration: ms, useNativeDriver: NATIVE });
    const open = (ms: number) => Animated.timing(blink, { toValue: 0, duration: ms, useNativeDriver: NATIVE });

    const looking = Animated.loop(
      Animated.sequence([
        Animated.delay(1600),
        to(1, 820),
        Animated.delay(1900),
        to(-0.8, 940),
        Animated.delay(1600),
        to(0, 760),
        Animated.delay(2400),
      ])
    );
    const blinking = Animated.loop(
      Animated.sequence([Animated.delay(4200), shut(80), open(150), Animated.delay(1200), shut(80), open(150)])
    );
    looking.start();
    blinking.start();
    return () => {
      looking.stop();
      blinking.stop();
    };
  }, [awake, wander, blink]);

  const tx = tilt?.x ?? still;
  const ty = tilt?.y ?? still;
  const deg = (v: Animated.Value, by: number) =>
    v.interpolate({ inputRange: [-1, 1], outputRange: [`${by}deg`, `${-by}deg`] });
  // The eye looks where it wanders, and a little further whichever way the phone is leaning.
  const look = Animated.add(
    wander.interpolate({ inputRange: [-1, 1], outputRange: [-LOOK, LOOK] }),
    tx.interpolate({ inputRange: [-1, 1], outputRange: [-LOOK * 0.7, LOOK * 0.7] })
  );

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* the warm light the lens throws while the duty runs */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size * 1.6,
          height: size * 1.6,
          borderRadius: size * 0.8,
          backgroundImage:
            'radial-gradient(circle, rgba(224,188,128,0.30) 0%, rgba(224,188,128,0.09) 45%, rgba(224,188,128,0) 70%)',
          opacity: Animated.multiply(level, breath.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] })),
          transform: [
            { translateX: tx.interpolate({ inputRange: [-1, 1], outputRange: [10, -10] }) },
            { translateY: ty.interpolate({ inputRange: [-1, 1], outputRange: [8, -8] }) },
          ],
        }}
      />

      {/* the ripple that goes out the moment the lens is punched */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size * 0.94,
          height: size * 0.94,
          borderRadius: size * 0.47,
          borderWidth: 1.2,
          borderColor: C.gold,
          opacity: burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.45, 0] }),
          transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.4] }) }],
        }}
      />

      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          boxShadow: lit ? SH.glowGold : SH.float,
          transform: [{ perspective: 900 }, { rotateY: deg(tx, 9) }, { rotateX: deg(ty, -9) }],
        }}
      >
        <Glass size={size} />

        {/* the eye, shut to a line as it blinks and resting closed when no duty is on */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { scaleY: awake ? blink.interpolate({ inputRange: [0, 1], outputRange: [1, 0.06] }) : 0.3 },
              ],
            },
          ]}
        >
          <Eye size={size} lit={lit} look={look} />
        </Animated.View>

        <Ring size={size} level={level} />

        {/* the tick that closes the day */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: size * 0.07,
            bottom: size * 0.09,
            width: size * 0.24,
            height: size * 0.24,
            borderRadius: size * 0.12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: 'linear-gradient(145deg, #19A381 0%, #0A6350 100%)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.45)',
            boxShadow: '0px 6px 16px rgba(10,99,80,0.45)',
            opacity: tick,
            transform: [{ scale: tick.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
          }}
        >
          <Svg width={size * 0.14} height={size * 0.14} viewBox="0 0 24 24">
            <Path d="M5 12.5l4.5 4.5L19 7.5" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** The lens, and under it the one big button of a staff member's screen. Pressing either works. */
export function DialButton({
  state,
  label,
  onPress,
  busy,
  testID,
  size = 250,
  tilt,
}: {
  state: DialState;
  label: string;
  onPress?: () => void;
  busy?: boolean;
  testID?: string;
  size?: number;
  tilt?: Tilt;
}) {
  const press = useRef(new Animated.Value(0)).current;
  const can = !!onPress && !busy;
  const go = (to: number) =>
    Animated.spring(press, { toValue: to, speed: 30, bounciness: to ? 0 : 8, useNativeDriver: NATIVE }).start();
  const gold = state === 'empty';

  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy, disabled: !can }}
      disabled={!can}
      onPress={onPress}
      onPressIn={() => {
        go(1);
        tap('medium');
      }}
      onPressOut={() => go(0)}
      style={{ alignSelf: 'center', alignItems: 'center' }}
    >
      <Animated.View
        style={{
          transform: [
            { perspective: 900 },
            { rotateX: press.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '8deg'] }) },
            { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.965] }) },
          ],
        }}
      >
        <DialScene state={state} size={size} tilt={tilt} />
      </Animated.View>

      <Animated.View
        style={{
          marginTop: 6,
          minWidth: size * 0.72,
          borderRadius: 999,
          paddingVertical: 15,
          paddingHorizontal: 30,
          alignItems: 'center',
          backgroundImage: gold
            ? 'linear-gradient(135deg, #F6E3BC 0%, #E0BC80 45%, #C79A4E 100%)'
            : 'linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.09) 100%)',
          borderWidth: 1,
          borderColor: gold ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.4)',
          opacity: can ? 1 : 0.6,
          boxShadow: gold ? SH.press : '0px 8px 20px rgba(4,6,12,0.45)',
          transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }],
        }}
      >
        <Text
          style={{
            fontFamily: F.bold,
            fontSize: 17,
            lineHeight: 24,
            color: gold ? '#2A2008' : '#FFFFFF',
            letterSpacing: 0.3,
          }}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}
