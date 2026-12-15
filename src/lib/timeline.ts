import type { Attendance } from './types.ts';

/** One thing that happened in a staff member's day, for the admin's timeline. */
export type TimelineEvent =
  | { kind: 'in'; at: number }
  | { kind: 'exit'; at: number }
  /** Back in the zone after `durMin` minutes outside. */
  | { kind: 'return'; at: number; durMin: number }
  | { kind: 'out'; at: number };

/**
 * A day as a list of moments in the order they happened: Punch In, each time the person left the
 * zone and came back, and Punch Out. A stretch outside that ended at Punch Out shows only the exit,
 * because leaving for the day is not "coming back".
 */
export function dayTimeline(att: Attendance | null | undefined): TimelineEvent[] {
  if (!att || att.inAt == null) return [];
  const events: TimelineEvent[] = [{ kind: 'in', at: att.inAt }];
  for (const o of att.outs) {
    events.push({ kind: 'exit', at: o.l });
    if (o.r != null && (att.outAt == null || o.r < att.outAt)) {
      events.push({ kind: 'return', at: o.r, durMin: Math.max(0, Math.round((o.r - o.l) / 60000)) });
    }
  }
  if (att.outAt != null) events.push({ kind: 'out', at: att.outAt });
  const order = { in: 0, exit: 1, return: 2, out: 3 };
  return events.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind]);
}
