import "server-only";
import { computeSlots, hoursForDay, overlaps } from "./slots";
import { store } from "./store";
import { adminLinkLine, bookingLines, gcalCreate, gcalDelete, notifyPeja } from "./notify";
import { computeStreaks } from "./streaks";
import { addDays, todayIn, weekdayOf, zonedToUtc } from "./time";
import type { Barber, Booking, Customer, NewBooking } from "./types";

/** Najviše aktivnih (budućih) termina po nalogu, da neko ne zauzme pola kalendara. */
export const MAX_ACTIVE_BOOKINGS = 3;
/** Istoriju termina čuvamo pola godine. */
export const HISTORY_DAYS = 183;

const DAY_MS = 86400_000;

export function dayRange(day: string, tz: string) {
  return {
    from: zonedToUtc(day, "00:00", tz).toISOString(),
    to: zonedToUtc(addDays(day, 1), "00:00", tz).toISOString(),
  };
}

/** Frizer iz zahtjeva; ako nije zadat, prvi aktivni (Peja). Neaktivan ili nepoznat vraća null. */
export async function pickBarber(barberId?: string | null): Promise<Barber | null> {
  const list = await store().getBarbers(false);
  if (!barberId) return list[0] ?? null;
  return list.find((b) => b.id === barberId) ?? null;
}

export async function barberName(id: string) {
  const list = await store().getBarbers(true);
  return list.find((b) => b.id === id)?.name;
}

export type BarberServiceView = {
  id: string;
  name: string;
  price: number | null;
  imageVersion: number;
  imageUrl: string | null;
};

/** Usluge koje frizer nudi: aktivne, uključene za njega, sa njegovom cijenom ako je ima. */
export async function servicesForBarber(barberId: string): Promise<BarberServiceView[]> {
  const [services, overrides] = await Promise.all([store().getServices(false), store().getBarberServices(barberId)]);
  return services
    .filter((s) => overrides.find((o) => o.service_id === s.id)?.enabled !== false)
    .map((s) => {
      const o = overrides.find((x) => x.service_id === s.id);
      return { id: s.id, name: s.name, price: o?.price_eur ?? s.price_eur, imageVersion: s.image_version, imageUrl: s.image_url ?? null };
    });
}

/** Trajanje termina: sopstveno za frizera ako ga ima, inače opšte. */
async function slotMinutesFor(barberId: string, fallback: number) {
  const b = (await store().getBarbers(true)).find((x) => x.id === barberId);
  return b?.slot_minutes ?? fallback;
}

/** Svi podaci za jedan dan jednog frizera: radno vrijeme, termini sa statusom, rezervacije. */
export async function loadDay(day: string, barberId: string, now = new Date()) {
  const s = store();
  const [settings, weekly, overrides] = await Promise.all([
    s.getSettings(),
    s.getWeekly(barberId),
    s.getOverrides(barberId, day, day),
  ]);
  const tz = settings.timezone;
  const { from, to } = dayRange(day, tz);
  const bookings = await s.getBookings(from, to, { barberId });
  const override = overrides[0] ?? null;
  const hours = hoursForDay(day, weekly, override);
  const slotMinutes = await slotMinutesFor(barberId, settings.slot_minutes);
  const slots = computeSlots({
    day,
    hours,
    slotMinutes,
    bookings,
    now,
    minNoticeMinutes: settings.min_notice_minutes,
    tz,
  });
  return { settings: { ...settings, slot_minutes: slotMinutes }, hours, override, bookings, slots, tz };
}

/** Pregled narednih dana za javni kalendar (bez ličnih podataka). */
export async function loadAvailability(barberId: string, now = new Date()) {
  const s = store();
  const [settings, weekly] = await Promise.all([s.getSettings(), s.getWeekly(barberId)]);
  const tz = settings.timezone;
  const first = todayIn(tz, now);
  const last = addDays(first, settings.horizon_days - 1);
  const [overrides, bookings] = await Promise.all([
    s.getOverrides(barberId, first, last),
    s.getBookings(dayRange(first, tz).from, dayRange(last, tz).to, { barberId }),
  ]);
  const slotMinutes = await slotMinutesFor(barberId, settings.slot_minutes);
  const days = [];
  for (let i = 0; i < settings.horizon_days; i++) {
    const day = addDays(first, i);
    const hours = hoursForDay(day, weekly, overrides.find((o) => o.day === day));
    const slots = computeSlots({
      day,
      hours,
      slotMinutes,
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
  return { days, slotMinutes };
}

/** Upis u Google kalendar i obavještenje Peji; greške se samo bilježe da ne obore zakazivanje. */
export async function afterBooked(b: Booking, tz: string, notify: boolean) {
  const name = await barberName(b.barber_id);
  const jobs: Promise<unknown>[] = [
    gcalCreate(b, tz, name).then((id) => (id ? store().setGcalEventId(b.id, id) : null)),
  ];
  if (notify) {
    jobs.push(
      notifyPeja({
        subject: `Novi termin: ${b.name}`,
        title: "✂️ Novi termin",
        lines: bookingLines(b, tz, name),
      }),
    );
  }
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === "rejected") console.error("[obavještenje]", r.reason);
}

/* ---------- istorija, nizovi, blokiranje ---------- */

export async function customerHistory(customerId: string) {
  const since = new Date(Date.now() - HISTORY_DAYS * DAY_MS).toISOString();
  return store().getCustomerHistory(customerId, since);
}

export async function customerStreaks(customerId: string) {
  return computeStreaks(await customerHistory(customerId));
}

/** Briše termine starije od pola godine; najviše jednom na sat po instanci servera. */
let lastPurge = 0;
export async function purgeIfDue() {
  if (Date.now() - lastPurge < 3600_000) return;
  lastPurge = Date.now();
  await store()
    .purgeOldBookings(new Date(Date.now() - HISTORY_DAYS * DAY_MS).toISOString())
    .catch((e) => console.error("[čišćenje istorije]", e));
}

/* ---------- kreiranje ---------- */

export type CreateResult =
  | { ok: true; booking: Booking }
  | { ok: false; code: "taken" | "closed" | "overlap" | "limit" | "blocked" | "barber" | "service"; conflicts?: Booking[] };

export async function createWebBooking(input: {
  day: string;
  time: string;
  barberId?: string | null;
  serviceId?: string | null;
  note: string | null;
  customer: Customer;
}): Promise<CreateResult> {
  const { customer } = input;
  if (customer.blocked) return { ok: false, code: "blocked" };

  const barber = await pickBarber(input.barberId);
  if (!barber) return { ok: false, code: "barber" };

  const services = await servicesForBarber(barber.id);
  let service: BarberServiceView | null = null;
  if (services.length) {
    service = services.find((s) => s.id === input.serviceId) ?? null;
    if (!service) return { ok: false, code: "service" };
  }

  const active = await store().getCustomerBookings(customer.id, new Date().toISOString());
  if (active.length >= MAX_ACTIVE_BOOKINGS) return { ok: false, code: "limit" };

  const d = await loadDay(input.day, barber.id);
  const slot = d.slots.find((x) => x.time === input.time);
  if (!slot) return { ok: false, code: "closed" };
  if (slot.status !== "free") return { ok: false, code: "taken" };

  const booking = await store().createBooking({
    barber_id: barber.id,
    service_id: service?.id ?? null,
    service_name: service?.name ?? null,
    service_price: service?.price ?? null,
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
  input: {
    day: string;
    time: string;
    minutes: number;
    barberId?: string | null;
    serviceId?: string | null;
    name: string;
    phone: string | null;
    note: string | null;
  },
  force: boolean,
): Promise<CreateResult> {
  const settings = await store().getSettings();
  const tz = settings.timezone;
  const barber = await pickBarber(input.barberId);
  if (!barber) return { ok: false, code: "barber" };
  const all = await store().getServices(true);
  const service = input.serviceId ? all.find((s) => s.id === input.serviceId) : null;
  const override = service ? (await store().getBarberServices(barber.id)).find((o) => o.service_id === service.id) : null;
  const startsAt = zonedToUtc(input.day, input.time, tz);
  const endsAt = new Date(startsAt.getTime() + input.minutes * 60000);
  const existing = await store().getBookings(startsAt.toISOString(), endsAt.toISOString(), { barberId: barber.id });
  const conflicts = overlaps(startsAt, endsAt, existing);
  if (conflicts.length && !force) return { ok: false, code: "overlap", conflicts };
  const nb: NewBooking = {
    barber_id: barber.id,
    service_id: service?.id ?? null,
    service_name: service?.name ?? null,
    service_price: override?.price_eur ?? service?.price_eur ?? null,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    name: input.name,
    phone: input.phone,
    note: input.note,
    source: "admin",
  };
  return { ok: true, booking: await store().createBooking(nb) };
}

/* ---------- otkazivanje ---------- */

async function removeFromGcal(b: Booking | null) {
  if (b?.gcal_event_id) await gcalDelete(b.gcal_event_id).catch((e) => console.error("[gcal brisanje]", e));
}

export type CancelResult =
  | { ok: true; booking: Booking; flagged: boolean }
  | { ok: false; code: "notfound" | "late" | "past"; minutes?: number };

/** Mušterija otkazuje svoj termin: samo budući, i do roka koji je Peja podesio. */
export async function cancelByCustomer(customer: Customer, id: string): Promise<CancelResult> {
  const b = await store().getBooking(id);
  if (!b || b.customer_id !== customer.id || b.status !== "confirmed") return { ok: false, code: "notfound" };
  const start = Date.parse(b.starts_at);
  const now = Date.now();
  if (start <= now) return { ok: false, code: "past" };
  const settings = await store().getSettings();
  if (start - now < settings.cancel_notice_minutes * 60000) {
    return { ok: false, code: "late", minutes: settings.cancel_notice_minutes };
  }
  const done = await store().cancelBooking(id, "customer");
  if (!done) return { ok: false, code: "notfound" };
  await removeFromGcal(done);

  const tz = settings.timezone;
  const name = await barberName(done.barber_id);
  const streaks = await customerStreaks(customer.id);
  const flagged = settings.cancel_flag_after > 0 && streaks.cancels >= settings.cancel_flag_after;
  const lines = bookingLines(done, tz, name);
  if (flagged) lines.push(`⚠ Otkazao ${streaks.cancels} puta zaredom. Ti odlučuješ: nalog možeš da blokiraš u admin panelu (Mušterije).`, adminLinkLine());
  await notifyPeja({
    subject: `${flagged ? "⚠ " : ""}Termin otkazan: ${done.name}`,
    title: flagged ? "⚠️ Termin otkazan (više puta zaredom)" : "❌ Termin otkazan",
    lines: lines.filter(Boolean),
  });
  return { ok: true, booking: done, flagged };
}

/** Peja otkazuje termin; termin se oslobađa, mušterija to ne vodi sebi u minus. */
export async function cancelByAdmin(id: string) {
  const done = await store().cancelBooking(id, "admin");
  await removeFromGcal(done);
  return done;
}

/** Peja označi da se mušterija nije pojavila (ili poništi oznaku). Blokiranje je uvijek ručno: posle niza nedolazaka stiže samo upozorenje. */
export async function markNoShow(id: string, noShow: boolean) {
  const b = await store().setBookingStatus(id, noShow ? "no_show" : "confirmed");
  if (!b || !noShow || !b.customer_id) return { booking: b, flagged: false };
  const settings = await store().getSettings();
  const streaks = await customerStreaks(b.customer_id);
  if (settings.noshow_flag_after > 0 && streaks.noShows >= settings.noshow_flag_after) {
    await notifyPeja({
      subject: `⚠ Nije došao ${streaks.noShows} puta zaredom: ${b.name}`,
      title: "⚠️ Nedolasci zaredom",
      lines: [
        b.name,
        `Nije došao ${streaks.noShows} puta zaredom.`,
        "Ti odlučuješ: nalog možeš da blokiraš u admin panelu (Mušterije).",
        adminLinkLine(),
      ].filter(Boolean),
    });
    return { booking: b, flagged: true };
  }
  return { booking: b, flagged: false };
}
