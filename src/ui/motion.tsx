import * as Haptics from 'expo-haptics';
import { Accelerometer } from 'expo-sensors';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

// Movement in this app: things arrive by rising a little into place, buttons sink when pressed,
// and the duty dial is alive (a slow glow, a ring of light). Everything here moves only by sliding,
// scaling, turning or fading, which a phone can do without help from the app's own code.

/** On a phone the animations run outside the app's code; a browser has no such thing. */
export const NATIVE = Platform.OS !== 'web';

// A phone set to "remove animations" gets everything already in its place.
let reduce = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((on) => {
    reduce = on;
  })
  .catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
  reduce = on;
});

export function reducedMotion(): boolean {
  return reduce;
}

/** A small tick in the hand, on phones that can. */
export function tap(kind: 'light' | 'medium' | 'select' | 'success' | 'error' = 'light'): void {
  if (Platform.OS === 'web') return;
  try {
    const done =
      kind === 'success'
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : kind === 'error'
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
          : kind === 'select'
            ? Haptics.selectionAsync()
            : Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    done.catch(() => {});
  } catch {
    // No vibration on this phone: nothing to do.
  }
}

// ---------- arriving ----------

const StaggerCtx = createContext<{ take: () => number } | null>(null);

/**
 * Things inside arrive one after another instead of all at once. Whatever turns up later
 * (after loading, or when a part is opened) starts from the front of the queue again.
 */
export function Stagger({ children }: { children: React.ReactNode }) {
  const state = useRef({ n: 0, at: 0 });
  const api = useRef({
    take: () => {
      const now = Date.now();
      if (now - state.current.at > 320) state.current.n = 0;
      state.current.at = now;
      return state.current.n++;
    },
  });
  return <StaggerCtx.Provider value={api.current}>{children}</StaggerCtx.Provider>;
}

/** The style that makes a view fade in while rising `from` points into its place. */
export function useRise(opts?: { delay?: number; from?: number; ms?: number }) {
  const ctx = useContext(StaggerCtx);
  const [order] = useState(() => (opts?.delay != null || !ctx ? 0 : ctx.take()));
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const delay = opts?.delay ?? Math.min(order, 7) * 60;
  const ms = opts?.ms ?? 440;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: ms,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    });
    let arrived = false;
    anim.start(() => {
      arrived = true;
    });
    // Whatever happens to the animation, nothing may stay hidden: put it in its place by hand.
    const safety = setTimeout(() => {
      if (arrived) return;
      anim.stop();
      v.setValue(1);
    }, delay + ms + 700);
    return () => {
      clearTimeout(safety);
      anim.stop();
    };
    // Runs once, when the view first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const from = opts?.from ?? 16;
  return {
    opacity: v,
    transform: [
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };
}

export function Rise({
  children,
  style,
  delay,
  from,
  ms,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  from?: number;
  ms?: number;
}) {
  const rise = useRise({ delay, from, ms });
  return <Animated.View style={[style, rise]}>{children}</Animated.View>;
}

// ---------- staying alive ----------

/** A value that runs from 0 to 1 again and again, for things that never stop (steam, a swirl). */
export function useLoop(ms: number, opts?: { delay?: number; on?: boolean }): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  const on = opts?.on ?? true;
  const delay = opts?.delay ?? 0;
  useEffect(() => {
    if (!on || reduce) {
      v.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: NATIVE })
    );
    const timer = setTimeout(() => anim.start(), delay);
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [v, ms, on, delay]);
  return v;
}

/** A value that breathes: 0 → 1 → 0, again and again. */
export function useBreath(ms: number, on = true): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || reduce) {
      v.setValue(0);
      return;
    }
    const half = { duration: ms / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE };
    const anim = Animated.loop(
      Animated.sequence([Animated.timing(v, { toValue: 1, ...half }), Animated.timing(v, { toValue: 0, ...half })])
    );
    anim.start();
    return () => anim.stop();
  }, [v, ms, on]);
  return v;
}

/** A number that counts up to its value when it first appears, and from the old value when it changes. */
export function useCountUp(target: number, ms = 700): number {
  const [shown, setShown] = useState(reduce ? target : 0);
  const from = useRef(reduce ? target : 0);
  useEffect(() => {
    const start = from.current;
    if (reduce || !Number.isFinite(target) || start === target) {
      from.current = target;
      setShown(target);
      return;
    }
    const t0 = Date.now();
    let frame = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / ms);
      const value = p >= 1 ? target : start + (target - start) * (1 - Math.pow(1 - p, 3));
      from.current = value;
      setShown(value);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return shown;
}

// ---------- leaning ----------

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * How far the phone is being leaned, from -1 to 1 each way, so a picture can turn a little with
 * it and look solid. The way the phone is held at rest counts as level. Stays at 0 on a browser,
 * on a phone without the sensor, and while the app is not on screen.
 */
export function useTilt(on = true): { x: Animated.Value; y: Animated.Value } {
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || Platform.OS === 'web' || reduce) return;
    let alive = true;
    let hasSensor = false;
    let sub: { remove: () => void } | null = null;
    let restX = 0;
    let restY = 0;
    let first = true;

    const start = () => {
      if (!alive || !hasSensor || sub) return;
      try {
        first = true;
        Accelerometer.setUpdateInterval(70);
        sub = Accelerometer.addListener((m) => {
          if (first) {
            restX = m.x;
            restY = m.y;
            first = false;
          }
          // "Level" slowly follows the hand, so the picture settles back however the phone is held.
          restX += (m.x - restX) * 0.03;
          restY += (m.y - restY) * 0.03;
          const spring = { useNativeDriver: NATIVE, speed: 12, bounciness: 0 };
          Animated.spring(x, { toValue: clamp((m.x - restX) * 3.2, -1, 1), ...spring }).start();
          Animated.spring(y, { toValue: clamp((m.y - restY) * 3.2, -1, 1), ...spring }).start();
        });
      } catch {
        sub = null;
      }
    };
    const stop = () => {
      try {
        sub?.remove();
      } catch {
        // Already gone.
      }
      sub = null;
    };

    Accelerometer.isAvailableAsync()
      .then((ok) => {
        hasSensor = ok;
        start();
      })
      .catch(() => {});
    const app = AppState.addEventListener('change', (st) => (st === 'active' ? start() : stop()));
    return () => {
      alive = false;
      stop();
      app.remove();
    };
  }, [on, x, y]);
  return { x, y };
}
