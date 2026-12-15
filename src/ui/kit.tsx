import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { KeyboardTypeOptions, StyleProp, TextStyle, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { DialScene } from './Dial';
import { Icon } from './icons';
import type { IconName } from './icons';
import { NATIVE, Stagger, tap, useBreath, useCountUp, useRise } from './motion';
import { C, E, F, G, SH, TONE } from './theme';
import type { Tone } from './theme';

export { C, E, F, G, SH } from './theme';
export type { Tone } from './theme';

// Khadi jaisi bareek bunayi: ek chhota sa tile jo poore page par baar-baar bichh jata hai.
const GRAIN_DARK = require('../../assets/grain-dark.png');
const GRAIN_LIGHT = require('../../assets/grain-light.png');

/** Where a browser can fetch the woven tile from. Every bundler hands it over a little differently. */
function grainUri(tile: unknown): string {
  const resolve = (Image as unknown as { resolveAssetSource?: (x: unknown) => { uri?: string } }).resolveAssetSource;
  const found = (resolve ? resolve(tile) : null) ?? tile;
  if (typeof found === 'string') return found;
  if (typeof found === 'object' && found !== null && typeof (found as { uri?: unknown }).uri === 'string') {
    return (found as { uri: string }).uri;
  }
  return '';
}

/**
 * The weave over a surface. On the page it is a shade darker than the paper, on the indigo band a
 * shade lighter: either way it is felt rather than seen, and it stops a big flat colour looking dead.
 */
export function Grain({ on = 'light' }: { on?: 'light' | 'dark' }) {
  const tile = on === 'light' ? GRAIN_DARK : GRAIN_LIGHT;
  // A phone tiles the picture itself; a browser is told to tile it in its own words.
  if (Platform.OS === 'web') {
    const uri = grainUri(tile);
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundImage: `url("${uri}")`, backgroundRepeat: 'repeat', backgroundSize: '96px 96px' } as object,
        ]}
      />
    );
  }
  return <Image source={tile} resizeMode="repeat" pointerEvents="none" style={StyleSheet.absoluteFill as object} />;
}

/**
 * Room to leave at the bottom of every page for a bar that floats over it (the admin's tabs).
 * Pages scroll under the bar, and this keeps their last lines reachable.
 */
export const FloatingBarSpace = createContext(0);

// ---------- text ----------

/** The cafe's name the way it is written on the board: the two dots in saffron. */
export function Brand({
  name,
  size = 26,
  color = C.cream,
  style,
}: {
  name: string;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  // The last word of the name is the one lit in champagne: "Meri **Duty**".
  const parts = name.trim().split(/\s+/);
  const last = parts.length - 1;
  return (
    <Text
      numberOfLines={1}
      accessibilityRole="header"
      accessibilityLabel={name}
      style={[{ fontFamily: F.brand, fontSize: size, lineHeight: Math.round(size * 1.5), color }, style]}
    >
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <Text> </Text> : null}
          <Text style={i === last && parts.length > 1 ? { color: C.gold } : undefined}>{part}</Text>
        </React.Fragment>
      ))}
    </Text>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h1, style]}>{children}</Text>;
}

export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text accessibilityRole="header" style={[s.h2, style]}>
      {children}
    </Text>
  );
}

export function Txt({
  children,
  muted,
  small,
  bold,
  semi,
  center,
  color,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  muted?: boolean;
  small?: boolean;
  bold?: boolean;
  semi?: boolean;
  center?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        s.txt,
        small && s.small,
        muted && { color: C.muted },
        semi && { fontFamily: F.semi },
        bold && { fontFamily: F.bold },
        center && { textAlign: 'center' },
        color ? { color } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// ---------- layout ----------

function HeaderButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [s.headerBtn, pressed && { opacity: 0.6, transform: [{ scale: 0.94 }] }]}
    >
      <Icon name={icon} color={C.cream} size={22} />
    </Pressable>
  );
}

function HeaderWords({ title, subtitle, brand, big }: { title: string; subtitle?: string; brand?: boolean; big?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      {brand ? (
        <Brand name={title} size={28} />
      ) : (
        <Text
          style={[s.headerTitle, big && { fontSize: 26, lineHeight: 39 }]}
          numberOfLines={big ? 2 : 1}
          adjustsFontSizeToFit={big}
          minimumFontScale={0.8}
          accessibilityRole="header"
        >
          {title}
        </Text>
      )}
      {subtitle ? (
        <Text style={s.headerSub} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/** The dark band along the top of a page. On a sheet it has no status bar to make room for. */
function Header({
  title,
  subtitle,
  right,
  onBack,
  onClose,
  brand,
  roomForTray,
  sheet,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onBack?: () => void;
  onClose?: () => void;
  brand?: boolean;
  roomForTray?: boolean;
  sheet?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        s.header,
        { paddingTop: sheet ? 20 : insets.top + 12, paddingBottom: roomForTray ? 52 : 18 },
        sheet && { borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
      ]}
    >
      <Grain on="dark" />
      <View style={s.headerGlow} />
      {sheet ? <View style={s.grab} /> : null}
      {onBack ? <HeaderButton icon="back" label={t('Wapas')} onPress={onBack} /> : null}
      <HeaderWords title={title} subtitle={subtitle} brand={brand} />
      {right}
      {onClose ? <HeaderButton icon="close" label={t('Band karein')} onPress={onClose} /> : null}
    </View>
  );
}

/** The warm light that falls across the indigo stage. It breathes, slowly, and nothing else does. */
function StageGlow() {
  const breath = useBreath(5600);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.stageGlow,
        {
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }],
        },
      ]}
    />
  );
}

export function Screen({
  title,
  subtitle,
  right,
  onBack,
  brand,
  tray,
  hero,
  children,
  scroll = true,
  footer,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  onBack?: () => void;
  /** Write the title as the cafe's name (saffron dots). */
  brand?: boolean;
  /** A card that sits half on the dark band, half on the page. */
  tray?: React.ReactNode;
  /**
   * The one big thing of the page, shown on a tall dark stage under the title. The stage scrolls
   * away with the page, sinking a little as the page rises over it.
   */
  hero?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(FloatingBarSpace);
  const bottom = 28 + (footer ? 0 : insets.bottom) + barSpace;
  const scrollY = useRef(new Animated.Value(0)).current;

  if (hero) {
    return (
      <View style={s.screen}>
        <Grain />
        <Stagger>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <Animated.ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: bottom }}
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={16}
              onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: NATIVE })}
            >
              <View style={[s.stage, { paddingTop: insets.top + 12, paddingBottom: tray ? 60 : 28 }]}>
                <Grain on="dark" />
                <StageGlow />
                {title ? (
                  <View style={s.stageHead}>
                    <HeaderWords title={title} subtitle={subtitle} brand={brand} big />
                    {right}
                  </View>
                ) : null}
                <Animated.View
                  style={{
                    opacity: scrollY.interpolate({ inputRange: [0, 320], outputRange: [1, 0.25], extrapolate: 'clamp' }),
                    transform: [
                      { translateY: scrollY.interpolate({ inputRange: [0, 400], outputRange: [0, 110], extrapolate: 'clamp' }) },
                    ],
                  }}
                >
                  {hero}
                </Animated.View>
              </View>
              {tray ? <View style={s.trayWrap}>{tray}</View> : null}
              <View style={s.body}>{children}</View>
            </Animated.ScrollView>
          </KeyboardAvoidingView>
          {/* Keeps the clock and battery readable once the dark stage has scrolled away. */}
          <Animated.View
            style={[
              s.statusShade,
              {
                height: insets.top,
                opacity: scrollY.interpolate({ inputRange: [0, 60], outputRange: [0, 1], extrapolate: 'clamp' }),
              },
            ]}
          />
          {footer ? <View style={{ paddingBottom: insets.bottom, backgroundColor: C.card }}>{footer}</View> : null}
        </Stagger>
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <Grain />
      <Stagger>
        {title ? (
          <Header title={title} subtitle={subtitle} right={right} onBack={onBack} brand={brand} roomForTray={!!tray} />
        ) : (
          <View style={{ height: insets.top, backgroundColor: C.kadakDeep }} />
        )}
        {tray ? <View style={s.trayWrap}>{tray}</View> : null}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          {scroll ? (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[s.body, { paddingBottom: bottom }]}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[s.body, { flex: 1 }]}>{children}</View>
          )}
        </KeyboardAvoidingView>
        {footer ? <View style={{ paddingBottom: insets.bottom, backgroundColor: C.card }}>{footer}</View> : null}
      </Stagger>
    </View>
  );
}

/** A slab of cream resting on the page. It arrives by rising into place. */
export function Card({
  children,
  style,
  tone,
  flush,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: Tone;
  /** No inner padding: for a list whose rows bring their own. */
  flush?: boolean;
}) {
  const rise = useRise();
  return (
    <Animated.View
      style={[
        s.card,
        tone ? { backgroundColor: TONE[tone].bg, borderColor: TONE[tone].bg } : s.cardFace,
        flush && { padding: 0, overflow: 'hidden' },
        style,
        rise,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** A raised slab for the few numbers that matter most on a screen. Children are spaced evenly with a rule between. */
export function Tray({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = React.Children.toArray(children).filter(Boolean);
  const rise = useRise({ from: 22 });
  return (
    <Animated.View style={[s.tray, style, rise]}>
      {items.map((child, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <View style={s.trayRule} /> : null}
          <View style={{ flex: 1 }}>{child}</View>
        </React.Fragment>
      ))}
    </Animated.View>
  );
}

export function Row({
  children,
  style,
  gap = 8,
  wrap,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
  wrap?: boolean;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>
      {children}
    </View>
  );
}

export function Gap({ h = 12 }: { h?: number }) {
  return <View style={{ height: h }} />;
}

export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: C.line }, style]} />;
}

/** One row of a list inside a flush Card. Rows after the first get a hairline above them. */
export function ListRow({
  children,
  onPress,
  first,
  label,
  testID,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  first?: boolean;
  label?: string;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? label : undefined}
      style={({ pressed }) => [s.listRow, !first && s.listRowRule, pressed && { backgroundColor: C.chaiBg }]}
    >
      {children}
    </Pressable>
  );
}

/** A name's first letter on a round bead. */
export function Initial({ name, tone = 'info', size = 42 }: { name: string; tone?: Tone; size?: number }) {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: TONE[tone].bg,
        backgroundImage: `linear-gradient(160deg, #FFFFFF 0%, ${TONE[tone].bg} 62%)`,
        borderWidth: 1.5,
        borderColor: '#FFFFFF',
        boxShadow: SH.small,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: F.bold, fontSize: size * 0.45, lineHeight: size * 0.68, color: TONE[tone].fg }}>
        {letter}
      </Text>
    </View>
  );
}

/** "Salary ........ ₹12,000", the way a price is written on a menu card. */
export function Line({
  label,
  value,
  color,
  strong,
  small,
}: {
  label: string;
  value: string;
  color?: string;
  strong?: boolean;
  small?: boolean;
}) {
  const size = small ? 14 : 16;
  return (
    <View style={s.line} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[s.lineLabel, { fontSize: size, lineHeight: size * 1.5 }, strong && { fontFamily: F.bold, color: C.ink }]}>
        {label}
      </Text>
      <Text style={s.lineDots} numberOfLines={1} ellipsizeMode="clip">
        {'. '.repeat(60)}
      </Text>
      <Text
        style={[
          s.lineValue,
          { fontSize: strong ? size + 5 : size, lineHeight: (strong ? size + 5 : size) * 1.5 },
          strong && { fontFamily: F.bold },
          color ? { color } : null,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

// ---------- controls ----------

type BtnKind = 'primary' | 'danger' | 'good' | 'gold' | 'outline' | 'soft' | 'ghost';

/** What each kind of button is made of: the lit face, its writing, and the light it throws. */
const BTN: Record<
  BtnKind,
  { face: string; grad?: string; fg: string; border?: string; shine?: number; glow?: string }
> = {
  primary: { face: C.chai, grad: G.gold, fg: '#2A2008', glow: SH.press, border: 'rgba(255,255,255,0.7)' },
  good: { face: C.good, grad: G.good, fg: '#FFFFFF', glow: '0px 10px 24px rgba(13,110,86,0.30)', border: 'rgba(255,255,255,0.3)' },
  danger: { face: C.bad, grad: G.bad, fg: '#FFFFFF', glow: '0px 10px 24px rgba(176,45,34,0.28)', border: 'rgba(255,255,255,0.3)' },
  gold: { face: C.gold, grad: G.gold, fg: '#2A2008', glow: SH.press, border: 'rgba(255,255,255,0.75)' },
  soft: { face: C.chaiBg, grad: G.soft, fg: C.goldDeep, border: E.soft },
  outline: { face: C.white, grad: G.white, fg: C.ink, border: E.outline, glow: SH.small },
  ghost: { face: 'transparent', fg: C.muted },
};

/** A button with a body: it stands a little proud of the page and sinks when pressed. */
export function Btn({
  label,
  onPress,
  kind = 'primary',
  big,
  small,
  disabled,
  busy,
  icon,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  kind?: BtnKind;
  big?: boolean;
  small?: boolean;
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const look = BTN[kind];
  const radius = big ? 18 : small ? 12 : 15;
  const off = disabled || busy;
  const press = useRef(new Animated.Value(0)).current;
  const go = (to: number) =>
    Animated.spring(press, { toValue: to, speed: 40, bounciness: to ? 0 : 9, useNativeDriver: NATIVE }).start();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      onPressIn={() => {
        go(1);
        if (look.grad) tap('light');
      }}
      onPressOut={() => go(0)}
      style={[off && { opacity: 0.5 }, style]}
    >
      <Animated.View
        style={[
          s.btn,
          big && s.btnBig,
          small && s.btnSmall,
          { borderRadius: radius, backgroundColor: look.face },
          look.grad ? { backgroundImage: look.grad } : null,
          look.border ? { borderWidth: 1, borderColor: look.border } : null,
          look.glow ? { boxShadow: look.glow } : null,
          { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.975] }) }] },
        ]}
      >
        {look.shine ? (
          <View style={[s.btnShine, { left: radius, right: radius, backgroundColor: `rgba(255,255,255,${look.shine})` }]} />
        ) : null}
        {busy ? (
          <ActivityIndicator color={look.fg} />
        ) : (
          <>
            {icon ? <Icon name={icon} color={look.fg} size={small ? 18 : 20} /> : null}
            <Text style={[s.btnText, big && s.btnTextBig, small && s.btnTextSmall, { color: look.fg }]}>{label}</Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secure,
  error,
  hint,
  autoCapitalize,
  maxLength,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secure?: boolean;
  error?: string | null;
  hint?: string;
  autoCapitalize?: 'none' | 'words' | 'characters' | 'sentences';
  maxLength?: number;
  testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        keyboardType={keyboardType}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize ?? 'none'}
        autoCorrect={false}
        maxLength={maxLength}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          s.input,
          focused && { borderColor: C.chai, boxShadow: '0px 0px 0px 4px rgba(232,145,31,0.20)' },
          error ? { borderColor: C.bad } : null,
        ]}
      />
      {error ? <Text style={s.fieldError}>{error}</Text> : hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** A small key that can be on or off. It dips under the finger. */
export function Chip({
  label,
  on,
  onPress,
  dark,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  /** On the dark band a picked chip goes gold, because dark-on-dark would disappear. */
  dark?: boolean;
}) {
  const press = useRef(new Animated.Value(0)).current;
  const go = (to: number) =>
    Animated.spring(press, { toValue: to, speed: 40, bounciness: to ? 0 : 12, useNativeDriver: NATIVE }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap('select');
        onPress();
      }}
      onPressIn={() => go(1)}
      onPressOut={() => go(0)}
    >
      <Animated.View
        style={[
          s.chip,
          on && s.chipOn,
          on && dark && ({ backgroundColor: C.gold, backgroundImage: G.gold, borderColor: 'rgba(255,255,255,0.6)' } as object),
          {
            transform: [
              { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [0, 2] }) },
              { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) },
            ],
          },
        ]}
      >
        <Text style={[s.chipText, on && { color: dark ? C.kadak : C.cream, fontFamily: F.semi }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T | T[];
  onChange: (v: T) => void;
  label?: string;
}) {
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => (
          <Chip key={String(o.value)} label={o.label} on={selected(o.value)} onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  );
}

/**
 * A bigger key that takes a colour of its own when picked: "Present", "Absent". It fills the
 * room its row gives it, and can carry a second line that says what picking it means.
 */
export function Choice({
  label,
  hint,
  tone = 'info',
  on,
  onPress,
  compact,
  a11yLabel,
  testID,
}: {
  label: string;
  hint?: string;
  tone?: Tone;
  on: boolean;
  onPress: () => void;
  /** A small one, for four in a row. */
  compact?: boolean;
  a11yLabel?: string;
  testID?: string;
}) {
  const press = useRef(new Animated.Value(0)).current;
  const go = (to: number) =>
    Animated.spring(press, { toValue: to, speed: 40, bounciness: to ? 0 : 12, useNativeDriver: NATIVE }).start();
  const look = TONE[tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap('select');
        onPress();
      }}
      onPressIn={() => go(1)}
      onPressOut={() => go(0)}
      style={{ flex: 1 }}
    >
      <Animated.View
        style={[
          s.choice,
          compact && s.choiceCompact,
          on ? { backgroundColor: look.bg, borderColor: look.edge } : s.choiceOff,
          {
            transform: [
              { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [0, 2.5] }) },
              { scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) },
            ],
          },
        ]}
      >
        <Text
          numberOfLines={2}
          style={[compact ? s.choiceTextCompact : s.choiceText, on && { color: look.fg, fontFamily: F.bold }]}
        >
          {label}
        </Text>
        {hint ? <Text style={[s.choiceHint, on && { color: look.fg }]}>{hint}</Text> : null}
        {on && !compact ? (
          <View style={[s.choiceTick, { backgroundColor: look.fg }]}>
            <Icon name="check" color="#FFFFFF" size={13} stroke={3} />
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** Two or three choices side by side. The raised thumb slides to the one that is picked. */
export function Segment<T extends string>({
  options,
  value,
  onChange,
  dark,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** For use on the dark band. */
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const [width, setWidth] = useState(0);
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(at, { toValue: index, speed: 16, bounciness: 7, useNativeDriver: NATIVE }).start();
  }, [at, index]);
  const item = width > 0 ? (width - 8) / options.length : 0;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[s.segment, dark ? s.segmentDark : s.segmentLight, style]}
    >
      {item > 0 ? (
        <Animated.View
          style={[
            s.segmentThumb,
            dark && { backgroundColor: C.kesar, backgroundImage: G.gold },
            { width: item, transform: [{ translateX: Animated.multiply(at, item) }] },
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) tap('select');
              onChange(o.value);
            }}
            style={s.segmentItem}
          >
            <Text
              numberOfLines={1}
              style={[
                s.segmentText,
                dark && { color: C.creamMuted },
                on && { fontFamily: F.bold, color: dark ? C.kadak : C.ink },
              ]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A short word about a row: "Late", "Zone ke bahar". */
/**
 * A day's earning as a small chip: green when it came in, grey-red when the day was cut.
 */
export function Coin({ amount, text, tone = 'good' }: { amount: number; text: string; tone?: Tone }) {
  const look = TONE[tone];
  return (
    <View accessibilityLabel={text}>
      <View style={[s.coin, { backgroundColor: look.bg, borderColor: look.edge }]}>
        <Text style={[s.coinText, { color: look.fg }]}>
          {amount > 0 ? '+' : ''}
          {text}
        </Text>
      </View>
    </View>
  );
}

/** The one number a screen is really about, on a band of brass. */
export function GoldLine({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={s.goldLine} testID={testID}>
      <Text style={s.goldLabel}>{label}</Text>
      <Text style={s.goldValue}>{value}</Text>
    </View>
  );
}

export function Pill({ label, tone = 'muted' }: { label: string; tone?: Tone }) {
  return (
    <View style={[s.pill, { backgroundColor: TONE[tone].bg }]}>
      <View style={[s.pillDot, { backgroundColor: TONE[tone].edge }]} />
      <Text style={[s.pillText, { color: TONE[tone].fg }]}>{label}</Text>
    </View>
  );
}

/** One number and what it counts. A count runs up to its value when it appears. */
export function Stat({
  value,
  label,
  tone,
  small,
  onPress,
  testID,
}: {
  value: string | number;
  label: string;
  tone?: Tone;
  /** For values that are words or times rather than a count. */
  small?: boolean;
  /** Given, the figure can be tapped to see the people behind it, and says so with a chevron. */
  onPress?: () => void;
  testID?: string;
}) {
  const counting = typeof value === 'number';
  const shown = useCountUp(counting ? value : 0);
  const inside = (
    <>
      <Text
        style={[s.statValue, small && { fontSize: 18, lineHeight: 32 }, tone ? { color: TONE[tone].fg } : null]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {counting ? Math.round(shown) : value}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
        {onPress ? <Icon name="chevRight" color={C.faint} size={14} /> : null}
      </View>
    </>
  );
  if (!onPress) {
    return (
      <View style={s.stat} accessible accessibilityLabel={`${label}: ${value}`}>
        {inside}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tap('select');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => [s.stat, s.statTap, pressed && { backgroundColor: C.chaiBg }]}
    >
      {inside}
    </Pressable>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={() => {
        tap('select');
        onPress();
      }}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [s.stepBtn, disabled && { opacity: 0.3 }, pressed && { transform: [{ translateY: 2 }], borderBottomWidth: 1 }]}
    >
      <Icon name={icon} color={C.chaiDark} />
    </Pressable>
  );
}

/** ‹ label › for moving between days or months. */
export function Stepper({
  label,
  onPrev,
  onNext,
  nextDisabled,
  testID,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  testID?: string;
}) {
  const rise = useRise();
  return (
    <Animated.View style={[s.stepper, rise]}>
      <StepButton icon="chevLeft" label={t('Pichhla')} onPress={onPrev} testID={testID ? `${testID}-prev` : undefined} />
      <Text style={s.stepLabel} numberOfLines={1}>
        {label}
      </Text>
      <StepButton
        icon="chevRight"
        label={t('Agla')}
        onPress={onNext}
        disabled={nextDisabled}
        testID={testID ? `${testID}-next` : undefined}
      />
    </Animated.View>
  );
}

export function Notice({ text, tone = 'info' }: { text: string; tone?: Tone }) {
  const rise = useRise({ from: 10 });
  return (
    <Animated.View
      style={[s.notice, { backgroundColor: TONE[tone].bg, borderLeftColor: TONE[tone].edge }, rise]}
      accessibilityRole={tone === 'bad' ? 'alert' : undefined}
    >
      <Text style={[s.noticeText, { color: tone === 'muted' ? C.muted : TONE[tone].fg }]}>{text}</Text>
    </Animated.View>
  );
}

/** While something is being fetched: the duty dial filling, on the same deep blue the app opens with. */
export function Loading({ text }: { text?: string }) {
  return (
    <View style={s.loading}>
      <DialScene state="full" size={190} sweep />
      {text ? <Text style={s.loadingText}>{text}</Text> : null}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={{ paddingVertical: 28, paddingHorizontal: 20, alignItems: 'center' }}>
      <Icon name="duty" color={C.faint} size={34} stroke={1.5} />
      <Text style={[s.txt, { color: C.muted, textAlign: 'center', marginTop: 10 }]}>{text}</Text>
    </View>
  );
}

/**
 * A sheet that comes up over the page, leaving a strip of the page showing above it. The phone's
 * back button, the cross, or a tap on that strip closes it.
 */
export function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const up = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) {
      up.setValue(0);
      return;
    }
    Animated.spring(up, { toValue: 1, speed: 13, bounciness: 5, useNativeDriver: NATIVE }).start();
  }, [visible, up]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={s.sheetDim}>
        <Pressable
          accessibilityLabel={t('Band karein')}
          onPress={onClose}
          style={{ height: insets.top + 16 }}
        />
        <Animated.View
          style={[
            s.sheet,
            {
              opacity: up.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }],
            },
          ]}
        >
          <Stagger>
            <Header title={title} subtitle={subtitle} onClose={onClose} sheet />
            <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
              <ScrollView
                contentContainerStyle={[s.body, { paddingBottom: 32 + insets.bottom }]}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            </KeyboardAvoidingView>
          </Stagger>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Yes/No question. Uses the browser's own dialog on web, the phone's on Android. */
export function confirm(title: string, message: string, yesLabel?: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm ? globalThis.confirm(`${title}\n\n${message}`) : true);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: t('Nahi'), style: 'cancel', onPress: () => resolve(false) },
        { text: yesLabel ?? t('Haan'), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

export function notify(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (globalThis.alert) globalThis.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.milk, backgroundImage: G.page },

  // the dark band along the top
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 10,
    backgroundColor: C.kadak,
    backgroundImage: G.band,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    boxShadow: SH.band,
    zIndex: 2,
  },
  headerGlow: {
    position: 'absolute',
    right: -80,
    top: -110,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundImage: 'radial-gradient(circle, rgba(224,188,128,0.24) 0%, rgba(224,188,128,0.07) 42%, rgba(224,188,128,0) 68%)',
    pointerEvents: 'none',
  },
  grab: {
    position: 'absolute',
    top: 8,
    left: '50%',
    marginLeft: -22,
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(237,241,255,0.35)',
  },
  headerTitle: { fontFamily: F.brand, fontSize: 23, lineHeight: 35, color: C.cream },
  headerSub: { fontFamily: F.reg, fontSize: 14, lineHeight: 21, color: C.creamMuted },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(237,241,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(237,241,255,0.22)',
  },

  // the tall dark stage of a page with a hero
  stage: {
    backgroundColor: C.kadak,
    backgroundImage: G.stage,
    borderBottomLeftRadius: 38,
    borderBottomRightRadius: 38,
    overflow: 'hidden',
    paddingHorizontal: 18,
    boxShadow: SH.band,
  },
  stageGlow: {
    position: 'absolute',
    left: -120,
    top: -150,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundImage: 'radial-gradient(circle, rgba(224,188,128,0.16) 0%, rgba(224,188,128,0.045) 45%, rgba(224,188,128,0) 68%)',
    pointerEvents: 'none',
  },
  stageHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  statusShade: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: C.kadakDeep, pointerEvents: 'none' },

  trayWrap: { marginTop: -38, paddingHorizontal: 16, zIndex: 3 },
  tray: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: C.card,
    backgroundImage: G.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 6,
    boxShadow: SH.raised,
  },
  trayRule: { width: 1, backgroundColor: C.line, marginVertical: 6 },
  body: { padding: 16, paddingTop: 18 },
  h1: { fontFamily: F.brand, fontSize: 26, lineHeight: 40, color: C.ink, marginBottom: 4 },
  h2: { fontFamily: F.bold, fontSize: 18, lineHeight: 27, color: C.ink, marginBottom: 8 },
  txt: { fontFamily: F.reg, fontSize: 16, lineHeight: 24, color: C.ink },
  small: { fontSize: 14, lineHeight: 21 },
  card: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    marginBottom: 16,
    boxShadow: SH.card,
  },
  cardFace: { backgroundColor: C.card, backgroundImage: G.card, borderColor: '#FFFFFF', borderBottomColor: E.line },
  listRow: { paddingHorizontal: 14, paddingVertical: 13 },
  listRowRule: { borderTopWidth: 1, borderTopColor: C.line },
  line: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 4 },
  lineLabel: { fontFamily: F.reg, color: C.muted, flexShrink: 1 },
  lineDots: { flex: 1, minWidth: 16, fontFamily: F.reg, fontSize: 12, lineHeight: 22, color: C.faint, marginHorizontal: 6 },
  lineValue: { fontFamily: F.semi, color: C.ink, textAlign: 'right' },

  btn: {
    flexGrow: 1,
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnBig: { minHeight: 62 },
  btnSmall: { minHeight: 40, paddingHorizontal: 12, paddingVertical: 6 },
  btnShine: { position: 'absolute', top: 0, height: 1, borderRadius: 1, pointerEvents: 'none' },
  btnText: { fontFamily: F.semi, fontSize: 16, lineHeight: 24, textAlign: 'center', flexShrink: 1 },
  btnTextBig: { fontFamily: F.bold, fontSize: 19, lineHeight: 28 },
  btnTextSmall: { fontSize: 14.5, lineHeight: 21 },

  label: { fontFamily: F.semi, fontSize: 14.5, lineHeight: 22, color: C.ink, marginBottom: 5 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontFamily: F.reg,
    fontSize: 17,
    color: C.ink,
    backgroundColor: '#FFFFFF',
  },
  fieldError: { fontFamily: F.med, color: C.bad, fontSize: 13.5, lineHeight: 20, marginTop: 4 },
  fieldHint: { fontFamily: F.reg, color: C.muted, fontSize: 13.5, lineHeight: 20, marginTop: 4 },

  chip: {
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: E.outline,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: SH.small,
  },
  chipOn: {
    backgroundColor: C.kadak,
    backgroundImage: G.kadak,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  chipText: { fontFamily: F.med, fontSize: 15, lineHeight: 23, color: C.ink },

  choice: {
    flexGrow: 1,
    minHeight: 64,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  choiceOff: { borderColor: E.outline, backgroundColor: '#FFFFFF', backgroundImage: G.white },
  choiceCompact: { minHeight: 50, borderRadius: 12, paddingHorizontal: 3, paddingVertical: 3, alignItems: 'center' },
  choiceText: { fontFamily: F.bold, fontSize: 17, lineHeight: 26, color: C.ink },
  choiceTextCompact: { fontFamily: F.med, fontSize: 13.5, lineHeight: 18, color: C.ink, textAlign: 'center' },
  choiceHint: { fontFamily: F.reg, fontSize: 13, lineHeight: 19, color: C.muted },
  choiceTick: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  segment: { flexDirection: 'row', borderRadius: 16, borderWidth: 1, padding: 3, marginBottom: 14 },
  segmentLight: { backgroundColor: C.mutedBg, backgroundImage: G.well, borderColor: 'rgba(20,28,51,0.07)' },
  segmentDark: { backgroundColor: 'rgba(8,13,28,0.35)', borderColor: 'rgba(237,241,255,0.16)' },
  segmentThumb: {
    position: 'absolute',
    left: 3,
    top: 3,
    bottom: 3,
    borderRadius: 13,
    backgroundColor: C.white,
    backgroundImage: G.white,
    boxShadow: SH.small,
  },
  segmentItem: { flex: 1, minHeight: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentText: { fontFamily: F.med, fontSize: 14.5, lineHeight: 22, color: C.muted },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 7,
    paddingRight: 9,
    paddingVertical: 1.5,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: F.semi, fontSize: 12.5, lineHeight: 19 },

  stat: { alignItems: 'center', paddingHorizontal: 4 },
  statTap: { paddingVertical: 4, borderRadius: 12 },
  coin: {
    minWidth: 76,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  coinText: { fontFamily: F.bold, fontSize: 15, lineHeight: 23 },
  goldLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: C.gold,
    backgroundImage: G.gold,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    boxShadow: SH.press,
  },
  goldLabel: { fontFamily: F.semi, fontSize: 15, lineHeight: 24, color: '#3C2D0C' },
  goldValue: { fontFamily: F.bold, fontSize: 21, lineHeight: 30, color: '#2A2008' },
  grainHold: { overflow: 'hidden' },
  statValue: { fontFamily: F.bold, fontSize: 25, lineHeight: 34, color: C.ink },
  statLabel: { fontFamily: F.med, fontSize: 12.5, lineHeight: 19, color: C.muted },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    backgroundImage: G.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    padding: 6,
    marginBottom: 16,
    boxShadow: SH.card,
  },
  stepBtn: {
    width: 46,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.chaiBg,
    backgroundImage: G.soft,
    borderWidth: 1,
    borderColor: E.soft,
  },
  stepLabel: { flex: 1, textAlign: 'center', fontFamily: F.bold, fontSize: 16.5, lineHeight: 25, color: C.ink },

  notice: {
    borderRadius: 14,
    borderLeftWidth: 4,
    paddingLeft: 12,
    paddingRight: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  noticeText: { fontFamily: F.med, fontSize: 14.5, lineHeight: 22 },

  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: C.kadak,
    backgroundImage: 'radial-gradient(circle, #3B5090 0%, #273A6E 55%, #16203F 100%)',
  },
  loadingText: { fontFamily: F.med, fontSize: 16, lineHeight: 24, color: C.creamMuted, marginTop: 6 },

  sheetDim: { flex: 1, backgroundColor: 'rgba(8,13,28,0.58)' },
  sheet: {
    flex: 1,
    backgroundColor: C.milk,
    backgroundImage: G.page,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: 'hidden',
    boxShadow: SH.float,
  },
});
