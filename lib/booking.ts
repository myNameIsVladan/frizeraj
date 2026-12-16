import "server-only";
import { computeSlots, hoursForDay, overlaps } from "./slots";
import { store } from "./store";
import { gcalCreate, gcalDelete, sendEmail, sendTelegram, telegramNew } from "./notify";
import { addDays, todayIn, weekdayOf, zonedToUtc } from "./time";
import type { Booking, Customer, NewBooking } from "./types";

/** Najviše aktivnih (budućih) termina po nalogu, da neko ne zauzme pola kalendara. */
export const MAX_ACTIVE_BOOKINGS = 3;

export function dayRange(day: string, tz: string) {
  return {
    from: zonedToUtc(day, "00:00", tz).toISOString(),
    to: zonedToUtc(addDays(day, 1), "00:00", tz).toISOString(),
  };
}

/** Svi podaci za jedan dan: radno vrijeme, termini sa statusom, rezervacije. */
export async function loadDay(day: string, now = new Date()) {
  const s = store();
  const [settings, weekly, overrides] = await Promise.all([
    s.getSettings(),
    s.getWeekly(),
    s.getOverrides(day, day),
  ]);
  const tz = settings.timezone;
  const { from, to } = dayRange(day, tz);
  const bookings = await s.getBookings(from, to);
  const override = overrides[0] ?? null;
  const hours = hoursForDay(day, weekly, override);
  const slots = computeSlots({
    day,
    hours,
    slotMinutes: settings.slot_minutes,
    bookings,
    now,
    minNoticeMinutes: settings.min_notice_minutes,
    tz,
  });
  return { settings, hours, override, bookings, slots, tz };
}

/** Pregled narednih dana za javni kalendar (bez ličnih podataka). */
export async function loadAvailability(now = new Date()) {
  const s = store();
  const [settings, weekly] = await Promise.all([s.getSettings(), s.getWeekly()]);
  const tz = settings.timezone;
  const first = todayIn(tz, now);
  const last = addDays(first, settings.horizon_days - 1);
  const [overrides, bookings] = await Promise.all([
    s.getOverrides(first, last),
    s.getBookings(dayRange(first, tz).from, dayRange(last, tz).to),
  ]);
  const days = [];
  for (let i = 0; i < settings.horizon_days; i++) {
    const day = addDays(first, i);
    const hours = hoursForDay(day, weekly, overrides.find((o) => o.day === day));
    const slots = computeSlots({
      day,
      hours,
      slotMinutes: settings.slot_minutes,
      bookings,
      now,
      minNoticeMinutes: settings.min_notice_minutes,
      tz,
    });
    days.push({
      day,
      weekday: weekdayOf(day),
      open: Boolean(hours),
      free: slots.filter((x) => x.status === "free").length,
    });
  }
  return { days, slotMinutes: settings.slot_minutes };
}

/** Obavještenja i upis u Google kalendar; greške se samo bilježe da ne obore zakazivanje. */
export async function afterBooked(b: Booking, tz: string, notify: boolean) {
  const jobs: Promise<unknown>[] = [
    gcalCreate(b, tz).then((id) => (id ? store().setGcalEventId(b.id, id) : null)),
  ];
  if (notify) jobs.push(sendEmail(b, tz), sendTelegram(telegramNew(b, tz)));
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === "rejected") console.error("[obavještenje]", r.reason);
}

export async function cancel(id: string) {
  const b = await store().cancelBooking(id);
  if (b?.gcal_event_id) {
    await gcalDelete(b.gcal_event_id).catch((e) => console.error("[gcal brisanje]", e));
  }
  return b;
}

export type CreateResult =
  | { ok: true; booking: Booking }
  | { ok: false; code: "taken" | "closed" | "overlap" | "limit"; conflicts?: Booking[] };

export async function createWebBooking(input: {
  day: string;
  time: string;
  note: string | null;
  customer: Customer;
}): Promise<CreateResult> {
  const { customer } = input;
  const active = await store().getCustomerBookings(customer.id, new Date().toISOString());
  if (active.length >= MAX_ACTIVE_BOOKINGS) return { ok: false, code: "limit" };
  const d = await loadDay(input.day);
  const slot = d.slots.find((x) => x.time === input.time);
  if (!slot) return { ok: false, code: "closed" };
  if (slot.status !== "free") return { ok: false, code: "taken" };
  const booking = await store().createBooking({
    starts_at: slot.startsAt,
    ends_at: slot.endsAt,
    name: `${customer.first_name} ${customer.last_name}`,
    phone: customer.phone,
    email: customer.email,
    customer_id: customer.id,
    note: input.note,
    source: "web",
  });
  return { ok: true, booking };
}

export async function createAdminBooking(
  input: { day: string; time: string; minutes: number; name: string; phone: string | null; note: string | null },
  force: boolean,
): Promise<CreateResult> {
  const settings = await store().getSettings();
  const tz = settings.timezone;
  const startsAt = zonedToUtc(input.day, input.time, tz);
  const endsAt = new Date(startsAt.getTime() + input.minutes * 60000);
  const existing = await store().getBookings(startsAt.toISOString(), endsAt.toISOString());
  const conflicts = overlaps(startsAt, endsAt, existing);
  if (conflicts.length && !force) return { ok: false, code: "overlap", conflicts };
  const nb: NewBooking = {
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    name: input.name,
    phone: input.phone,
    note: input.note,
    source: "admin",
  };
  return { ok: true, booking: await store().createBooking(nb) };
}
