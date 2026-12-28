import { fromMin, toMin, weekdayOf, zonedToUtc } from "./time";
import type { Booking, DayOverride, Slot, WeeklyHours, Window } from "./types";

/** Odbaci neispravne periode, poređaj ih i spoji one koji se preklapaju ili dodiruju. */
export function normalizeWindows(ws: Window[] | null | undefined): Window[] {
  const ok = (ws ?? [])
    .filter((w) => w && /^\d{2}:\d{2}$/.test(w.start) && /^\d{2}:\d{2}$/.test(w.end) && toMin(w.end) > toMin(w.start))
    .map((w) => ({ start: w.start, end: w.end }))
    .sort((a, b) => toMin(a.start) - toMin(b.start));
  const out: Window[] = [];
  for (const w of ok) {
    const last = out[out.length - 1];
    if (last && toMin(w.start) <= toMin(last.end)) {
      if (toMin(w.end) > toMin(last.end)) last.end = w.end;
    } else out.push(w);
  }
  return out;
}

/**
 * Periodi rada za konkretan dan. Izuzetak za datum ima prednost; bez izuzetka dan se otvara po
 * redovnom rasporedu samo ako je u "automatskom" opsegu (autoOpen).
 */
export function hoursForDay(
  day: string,
  weekly: WeeklyHours[],
  override: DayOverride | null | undefined,
  autoOpen = true,
): Window[] | null {
  if (override) {
    if (override.is_closed) return null;
    const w = normalizeWindows(override.windows);
    return w.length ? w : null;
  }
  if (!autoOpen) return null;
  const wk = weekly.find((x) => x.weekday === weekdayOf(day));
  if (!wk || !wk.is_open) return null;
  const w = normalizeWindows(wk.windows);
  return w.length ? w : null;
}

/** Svi termini jednog dana sa statusom (slobodan, zauzet, prošao/prekasno za zakazivanje). */
export function computeSlots(opts: {
  day: string;
  windows: Window[] | null;
  slotMinutes: number;
  bookings: Pick<Booking, "id" | "starts_at" | "ends_at">[];
  now: Date;
  minNoticeMinutes: number;
  tz: string;
}): Slot[] {
  const { day, windows, slotMinutes, bookings, now, minNoticeMinutes, tz } = opts;
  if (!windows?.length || slotMinutes <= 0) return [];
  const out: Slot[] = [];
  const earliest = now.getTime() + minNoticeMinutes * 60000;

  for (const w of normalizeWindows(windows)) {
    const end = toMin(w.end);
    // poslije zauzetog termina slobodni kreću od njegovog kraja (npr. 10:40), da se vrijeme ne gubi
    let t = toMin(w.start);
    while (t + slotMinutes <= end) {
      const startsAt = zonedToUtc(day, fromMin(t), tz);
      const endsAt = new Date(startsAt.getTime() + slotMinutes * 60000);
      const hit = bookings.find((b) => new Date(b.starts_at) < endsAt && new Date(b.ends_at) > startsAt);
      out.push({
        time: fromMin(t),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        status: hit ? "taken" : startsAt.getTime() < earliest ? "past" : "free",
        bookingId: hit?.id ?? null,
      });
      let next = t + slotMinutes;
      if (hit) {
        const hitEnd = t + Math.round((Date.parse(hit.ends_at) - startsAt.getTime()) / 60000);
        // dug termin pokriva više mjesta; inače nastavi tačno od njegovog kraja
        if (next + slotMinutes > hitEnd) next = hitEnd;
      }
      t = next;
    }
  }
  return out;
}

export function overlaps<T extends Pick<Booking, "starts_at" | "ends_at">>(
  startsAt: Date,
  endsAt: Date,
  bookings: T[],
): T[] {
  return bookings.filter((b) => new Date(b.starts_at) < endsAt && new Date(b.ends_at) > startsAt);
}
