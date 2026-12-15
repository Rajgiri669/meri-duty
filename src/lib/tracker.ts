import { distanceM } from './geo.ts';
import type { DateKey } from './time.ts';
import type { OutInterval, Zone } from './types.ts';

/** One reading from the phone's GPS. */
export type Fix = {
  lat: number;
  lng: number;
  /** Radius of uncertainty in metres, when the phone reports it. */
  acc: number | null;
  /** Epoch ms of the reading. */
  t: number;
  mocked?: boolean;
};

/** What the phone remembers about today's duty between GPS readings. */
export type TrackState = {
  date: DateKey;
  outside: boolean;
  /** When the phone first looked outside the zone, while waiting to be sure. */
  candSince: number | null;
  outs: OutInterval[];
  lastTickAt: number | null;
  gapMin: number;
  mock: boolean;
  lastDist: number | null;
  /** Where the phone last was, for the admin's "map mein dekhein". Absent in state saved by older versions. */
  lastLat?: number | null;
  lastLng?: number | null;
};

export type TrackEvent =
  | { type: 'exit'; at: number }
  | { type: 'return'; at: number; durMin: number }
  | { type: 'mock'; at: number }
  /** The phone gave no location for a long time (location off, phone off, or the app stopped). */
  | { type: 'gap'; from: number; at: number; durMin: number };

export type TrackConfig = {
  /** Readings vaguer than this many metres are not used to judge inside/outside. */
  maxAcc: number;
  /** The phone must look outside for this long before it counts as having left. */
  exitConfirmMs: number;
  /** Silence longer than this is added to the "no signal" total. */
  gapMs: number;
  /** Silence at least this long is also reported to the admin, once the phone is heard from again. */
  gapAlertMs: number;
  /** Extra metres allowed past the radius when deciding someone has come back. */
  returnSlack: number;
  maxOuts: number;
};

export const TRACK_CONFIG: TrackConfig = {
  maxAcc: 150,
  exitConfirmMs: 90 * 1000,
  gapMs: 10 * 60 * 1000,
  gapAlertMs: 15 * 60 * 1000,
  returnSlack: 10,
  maxOuts: 60,
};

export function newTrackState(date: DateKey, nowMs: number): TrackState {
  return {
    date,
    outside: false,
    candSince: null,
    outs: [],
    lastTickAt: nowMs,
    gapMin: 0,
    mock: false,
    lastDist: null,
  };
}

/**
 * The canteen this reading is closest to being inside: the one whose edge is nearest (or that it is
 * deepest inside). With one canteen that is simply it. `index` is its place in the list.
 */
export function nearestZone(fix: { lat: number; lng: number }, zones: Zone | Zone[]): { dist: number; zone: Zone; index: number } {
  const list = Array.isArray(zones) ? zones : [zones];
  let best = { dist: distanceM(fix, list[0]), zone: list[0], index: 0 };
  for (let i = 1; i < list.length; i++) {
    const dist = distanceM(fix, list[i]);
    if (dist - list[i].radius < best.dist - best.zone.radius) best = { dist, zone: list[i], index: i };
  }
  return best;
}

/** How far outside the radius a reading must be before it can be trusted as "outside". */
export function uncertaintyMargin(acc: number | null): number {
  return Math.min(Math.max(acc ?? 50, 10), 100);
}

/**
 * Feeds one GPS reading into the day's state and says what changed.
 *
 * GPS wanders indoors, so leaving is only declared when the reading is outside the radius by more
 * than its own uncertainty, and stays that way for `exitConfirmMs`. Coming back needs one reading
 * inside the radius (plus a small slack). The gap between the two thresholds stops flip-flopping.
 * With two canteens, being inside either one counts as inside (staff may be sent from one to the other).
 */
export function stepTracker(
  prev: TrackState,
  fix: Fix,
  zones: Zone | Zone[],
  cfg: TrackConfig = TRACK_CONFIG
): { state: TrackState; events: TrackEvent[] } {
  const events: TrackEvent[] = [];
  const st: TrackState = { ...prev, outs: prev.outs.map((o) => ({ ...o })) };

  if (st.lastTickAt != null && fix.t - st.lastTickAt > cfg.gapMs) {
    const durMin = Math.round((fix.t - st.lastTickAt) / 60000);
    st.gapMin += durMin;
    if (fix.t - st.lastTickAt >= cfg.gapAlertMs) {
      events.push({ type: 'gap', from: st.lastTickAt, at: fix.t, durMin });
    }
  }
  st.lastTickAt = fix.t;

  if (fix.mocked && !st.mock) {
    st.mock = true;
    events.push({ type: 'mock', at: fix.t });
  }

  if (fix.acc != null && fix.acc > cfg.maxAcc) {
    return { state: st, events };
  }
  // Only a reading sharp enough to judge the zone by is sharp enough to show on the admin's map: a
  // vague one can be a kilometre off, and would put the dot where the person never was.
  st.lastLat = fix.lat;
  st.lastLng = fix.lng;

  if (Array.isArray(zones) && zones.length === 0) return { state: st, events };
  const { dist, zone } = nearestZone(fix, zones);
  st.lastDist = Math.round(dist);

  if (!st.outside) {
    if (dist - uncertaintyMargin(fix.acc) > zone.radius) {
      if (st.candSince == null) {
        st.candSince = fix.t;
      } else if (fix.t - st.candSince >= cfg.exitConfirmMs) {
        st.outside = true;
        if (st.outs.length < cfg.maxOuts) st.outs.push({ l: st.candSince, r: null });
        events.push({ type: 'exit', at: st.candSince });
        st.candSince = null;
      }
    } else {
      st.candSince = null;
    }
  } else if (dist <= zone.radius + cfg.returnSlack) {
    st.outside = false;
    st.candSince = null;
    const open = st.outs[st.outs.length - 1];
    if (open && open.r == null) {
      open.r = fix.t;
      events.push({
        type: 'return',
        at: fix.t,
        durMin: Math.max(0, Math.round((fix.t - open.l) / 60000)),
      });
    }
  }

  return { state: st, events };
}

/**
 * Can this reading be accepted for a punch (IN or OUT)? With two canteens, either one will do;
 * `index` says which (its place in the list), `dist` is the distance to it.
 */
export function punchCheck(
  fix: Fix,
  zones: Zone | Zone[]
): { ok: boolean; dist: number; index: number; reason?: 'mock' | 'vague' | 'outside' } {
  const near = nearestZone(fix, zones);
  const zone = near.zone;
  const index = near.index;
  const dist = Math.round(near.dist);
  if (fix.mocked) return { ok: false, dist, index, reason: 'mock' };
  if (fix.acc != null && fix.acc > 150) return { ok: false, dist, index, reason: 'vague' };
  // Give the benefit of GPS wander, but never more than 50 m of it.
  const benefit = Math.min(fix.acc ?? 0, 50);
  if (dist - benefit > zone.radius) return { ok: false, dist, index, reason: 'outside' };
  return { ok: true, dist, index };
}
