import type { DayRow } from './attendance.ts';
import type { SiteNo } from './types.ts';

/** How a staff member's dot is drawn: inside a zone, outside every zone, or gone quiet. */
export type PinState = 'in' | 'out' | 'lost';

/** One staff member on the admin's map: where their phone last said it was. */
export type MapPin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  state: PinState;
  /** When the phone last reported, epoch ms. */
  at: number | null;
  site: SiteNo | null;
};

const onDuty = (r: DayRow) => !!r.att && r.att.inAt != null && r.att.outAt == null;

/**
 * Everyone on duty right now whose phone has said where it is. Nobody is shown after Punch Out:
 * the app does not look at a phone's location once duty is over.
 */
export function mapPins(rows: DayRow[]): MapPin[] {
  const pins: MapPin[] = [];
  for (const r of rows) {
    const a = r.att;
    if (!a || !onDuty(r) || a.lastLat == null || a.lastLng == null) continue;
    pins.push({
      id: r.emp.id,
      name: r.emp.name,
      lat: a.lastLat,
      lng: a.lastLng,
      // A phone that has gone quiet may no longer be where its dot is, whatever it said last.
      state: r.signalLostMin > 0 ? 'lost' : r.outNow ? 'out' : 'in',
      at: a.lastSeenAt,
      site: a.site ?? r.emp.site,
    });
  }
  return pins.sort((x, y) => x.name.localeCompare(y.name));
}

/** On duty, but no place known yet: an app from before 1.2.0, or the phone has not reported since Punch In. */
export function unplaced(rows: DayRow[]): DayRow[] {
  return rows.filter((r) => onDuty(r) && (r.att?.lastLat == null || r.att?.lastLng == null));
}
