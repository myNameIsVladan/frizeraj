import { fromMin, hm, toMin, weekdayOf, zonedToUtc } from "./time";
import type { Booking, DayHours, DayOverride, Slot, WeeklyHours } from "./types";

/** Radno vrijeme za konkretan dan: izuzetak ima prednost nad sedmičnim rasporedom. */
export function hoursForDay(
  day: string,
  weekly: WeeklyHours[],
  override: DayOverride | null | undefined,
): DayHours | null {
  if (override) {
    if (override.is_closed) return null;
    const start = hm(override.start_time);
    const end = hm(override.end_time);
    if (start && end && toMin(end) > toMin(start)) {
      return { start, end, breakStart: null, breakEnd: null };
    }
  }
  const w = weekly.find((x) => x.weekday === weekdayOf(day));
  if (!w || !w.is_open) return null;
  const start = hm(w.start_time)!;
  const end = hm(w.end_time)!;
  if (toMin(end) <= toMin(start)) return null;
  const bs = hm(w.break_start);
  const be = hm(w.break_end);
  const validBreak = bs && be && toMin(be) > toMin(bs);
  return { start, end, breakStart: validBreak ? bs : null, breakEnd: validBreak ? be : null };
}

/** Svi termini jednog dana sa statusom (slobodan, zauzet, prošao/prekasno za zakazivanje). */
export function computeSlots(opts: {
  day: string;
  hours: DayHours | null;
  slotMinutes: number;
  bookings: Pick<Booking, "id" | "starts_at" | "ends_at">[];
  now: Date;
  minNoticeMinutes: number;
  tz: string;
}): Slot[] {
  const { day, hours, slotMinutes, bookings, now, minNoticeMinutes, tz } = opts;
  if (!hours || slotMinutes <= 0) return [];
  const out: Slot[] = [];
  const end = toMin(hours.end);
  const bS = hours.breakStart ? toMin(hours.breakStart) : null;
  const bE = hours.breakEnd ? toMin(hours.breakEnd) : null;
  const earliest = now.getTime() + minNoticeMinutes * 60000;

  let t = toMin(hours.start);
  while (t + slotMinutes <= end) {
    const e = t + slotMinutes;
    if (bS !== null && bE !== null && t < bE && e > bS) {
      t = Math.max(bE, t + slotMinutes);
      continue;
    }
    const startsAt = zonedToUtc(day, fromMin(t), tz);
    const endsAt = new Date(startsAt.getTime() + slotMinutes * 60000);
    const hit = bookings.find(
      (b) => new Date(b.starts_at) < endsAt && new Date(b.ends_at) > startsAt,
    );
    out.push({
      time: fromMin(t),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status: hit ? "taken" : startsAt.getTime() < earliest ? "past" : "free",
      bookingId: hit?.id ?? null,
    });
    t = e;
  }
  return out;
}

export function overlaps<T extends Pick<Booking, "starts_at" | "ends_at">>(
  startsAt: Date,
  endsAt: Date,
  bookings: T[],
): T[] {
  return bookings.filter(
    (b) => new Date(b.starts_at) < endsAt && new Date(b.ends_at) > startsAt,
  );
}
