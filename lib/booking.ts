import "server-only";
import { planExtension, type Span } from "./extend";
import { computeSlots, hoursForDay, normalizeWindows, overlaps } from "./slots";
import { store } from "./store";
import { adminLinkLine, bookingLines, gcalCreate, gcalDelete, gcalUpdate, notifyPeja } from "./notify";
import { computeStreaks } from "./streaks";
import { addDays, diffDays, isDay, todayIn, weekdayOf, zonedParts, zonedToUtc } from "./time";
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

/** Da li se dan otvara sam po redovnom rasporedu (u opsegu "automatski N dana unaprijed"). */
function isAutoDay(day: string, today: string, autoDaysAhead: number) {
  const d = diffDays(today, day);
  return d >= 0 && d < autoDaysAhead;
}

async function barberOf(barberId: string) {
  return (await store().getBarbers(true)).find((x) => x.id === barberId) ?? null;
}

/** Svi podaci za jedan dan jednog frizera: periodi rada, termini sa statusom, rezervacije. */
export async function loadDay(day: string, barberId: string, now = new Date()) {
  const s = store();
  const [settings, weekly, overrides, barber] = await Promise.all([
    s.getSettings(),
    s.getWeekly(barberId),
    s.getOverrides(barberId, day, day),
    barberOf(barberId),
  ]);
  const tz = settings.timezone;
  const { from, to } = dayRange(day, tz);
  const bookings = await s.getBookings(from, to, { barberId });
  const override = overrides[0] ?? null;
  const auto = isAutoDay(day, todayIn(tz, now), barber?.auto_days_ahead ?? 30);
  const windows = hoursForDay(day, weekly, override, auto);
  const slotMinutes = barber?.slot_minutes ?? settings.slot_minutes;
  const slots = computeSlots({
    day,
    windows,
    slotMinutes,
    bookings,
    now,
    minNoticeMinutes: settings.min_notice_minutes,
    tz,
  });
  return { settings: { ...settings, slot_minutes: slotMinutes }, windows, override, bookings, slots, tz };
}

/** Pregled narednih dana za javni kalendar (bez ličnih podataka). */
export async function loadAvailability(barberId: string, now = new Date()) {
  const s = store();
  const [settings, weekly, barber] = await Promise.all([s.getSettings(), s.getWeekly(barberId), barberOf(barberId)]);
  const tz = settings.timezone;
  const first = todayIn(tz, now);
  const last = addDays(first, settings.horizon_days - 1);
  const [overrides, bookings] = await Promise.all([
    s.getOverrides(barberId, first, last),
    s.getBookings(dayRange(first, tz).from, dayRange(last, tz).to, { barberId }),
  ]);
  const slotMinutes = barber?.slot_minutes ?? settings.slot_minutes;
  const auto = barber?.auto_days_ahead ?? 30;
  const days = [];
  for (let i = 0; i < settings.horizon_days; i++) {
    const day = addDays(first, i);
    const windows = hoursForDay(day, weekly, overrides.find((o) => o.day === day), isAutoDay(day, first, auto));
    const slots = computeSlots({
      day,
      windows,
      slotMinutes,
      bookings,
      now,
      minNoticeMinutes: settings.min_notice_minutes,
      tz,
    });
    days.push({
      day,
      weekday: weekdayOf(day),
      open: Boolean(windows),
      free: slots.filter((x) => x.status === "free").length,
    });
  }
  return { days, slotMinutes };
}

export type DayState = {
  day: string;
  state: "open" | "closed";
  /** override = Peja je podesio taj datum; template = otvoren sam po redovnom rasporedu; none = nije otvoren */
  source: "override" | "template" | "none";
  windows: { start: string; end: string }[];
  booked: number;
};

/** Stanje svakog dana u rasponu, za admin kalendar (otvoreno, zatvoreno, koliko je zakazano). */
export async function loadDayStates(barberId: string, from: string, to: string, now = new Date()): Promise<DayState[]> {
  const s = store();
  const [settings, weekly, barber] = await Promise.all([s.getSettings(), s.getWeekly(barberId), barberOf(barberId)]);
  const tz = settings.timezone;
  const today = todayIn(tz, now);
  const [overrides, bookings] = await Promise.all([
    s.getOverrides(barberId, from, to),
    s.getBookings(dayRange(from, tz).from, dayRange(to, tz).to, { barberId }),
  ]);
  const perDay = new Map<string, number>();
  for (const b of bookings) {
    const d = zonedParts(new Date(b.starts_at), tz).day;
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const out: DayState[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const override = overrides.find((o) => o.day === day) ?? null;
    const auto = isAutoDay(day, today, barber?.auto_days_ahead ?? 30);
    const windows = hoursForDay(day, weekly, override, auto);
    out.push({
      day,
      state: windows ? "open" : "closed",
      source: override ? "override" : windows ? "template" : "none",
      windows: windows ?? [],
      booked: perDay.get(day) ?? 0,
    });
  }
  return out;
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
  | { ok: true; booking: Booking; shift?: Shift }
  | { ok: false; code: "shift"; shift: Shift; conflicts?: undefined }
  | { ok: false; code: "long"; conflicts?: undefined }
  | { ok: false; code: "taken" | "closed" | "overlap" | "limit" | "blocked" | "unverified" | "barber" | "service"; conflicts?: Booking[] };

/** Javno zakazivanje nikad ne pomjera druge termine. */
type WebResult = Exclude<CreateResult, { code: "shift" | "long" }>;

export async function createWebBooking(input: {
  day: string;
  time: string;
  barberId?: string | null;
  serviceId?: string | null;
  note: string | null;
  customer: Customer;
}): Promise<WebResult> {
  const { customer } = input;
  if (customer.blocked) return { ok: false, code: "blocked" };
  if (!customer.email_verified) return { ok: false, code: "unverified" };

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
  confirmShift = false,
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
  // termin duži od uobičajenog pomjera kasnije za razliku; preklapanje se gleda samo za uobičajeni dio
  const usual = barber.slot_minutes ?? settings.slot_minutes;
  const shifts = input.minutes > usual && endsAt.getTime() > Date.now();
  const usualEnd = shifts ? new Date(startsAt.getTime() + usual * 60000) : endsAt;
  const existing = await store().getBookings(startsAt.toISOString(), usualEnd.toISOString(), { barberId: barber.id });
  const conflicts = overlaps(startsAt, usualEnd, existing);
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
  let shift: Shift | undefined;
  let note: string | null = null;
  if (shifts) {
    const d = await loadDay(input.day, barber.id);
    note = d.override?.note ?? null;
    const virtual = { id: "novi", starts_at: nb.starts_at, ends_at: usualEnd.toISOString() };
    const plan = planShift(d, [...d.bookings, virtual], input.day, virtual.id, input.minutes, tz);
    if (!plan) return { ok: false, code: "long" };
    if (plan.changes.length || plan.hours) {
      if (!confirmShift) return { ok: false, code: "shift", shift: plan };
      shift = plan;
      await applyShift(barber.id, input.day, note, plan);
    }
  }
  return { ok: true, booking: await store().createBooking(nb), shift };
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

/** Peja otkazuje termin: oslobađa se, briše iz Google kalendara; razlog vidi i mušterija u profilu. */
export async function cancelByAdmin(id: string, reason?: string | null) {
  const done = await store().cancelBooking(id, "admin", reason?.trim() || null);
  await removeFromGcal(done);
  return done;
}

export type MoveResult =
  | { ok: true; booking: Booking; from: string }
  | { ok: false; code: "notfound" | "overlap" | "taken"; conflicts?: Booking[] };

/** Peja pomjera termin na drugi dan ili sat (isti frizer, ista dužina). Preklapanje traži potvrdu. */
export async function moveBooking(id: string, day: string, time: string, force: boolean): Promise<MoveResult> {
  const b = await store().getBooking(id);
  if (!b || b.status !== "confirmed") return { ok: false, code: "notfound" };
  const tz = (await store().getSettings()).timezone;
  const duration = Date.parse(b.ends_at) - Date.parse(b.starts_at);
  const startsAt = zonedToUtc(day, time, tz);
  const endsAt = new Date(startsAt.getTime() + duration);
  const others = (await store().getBookings(startsAt.toISOString(), endsAt.toISOString(), { barberId: b.barber_id })).filter(
    (x) => x.id !== id,
  );
  const conflicts = overlaps(startsAt, endsAt, others);
  if (conflicts.length && !force) return { ok: false, code: "overlap", conflicts };
  try {
    const moved = await store().moveBooking(id, startsAt.toISOString(), endsAt.toISOString());
    if (!moved) return { ok: false, code: "notfound" };
    return { ok: true, booking: moved, from: b.starts_at };
  } catch (e) {
    if (e instanceof Error && e.message.includes("zauzet")) return { ok: false, code: "taken" };
    throw e;
  }
}

export type ExtendChange = { booking: Booking; from: string; to: string };

export type ExtendResult =
  | {
      ok: true;
      booking: Booking;
      changes: ExtendChange[];
      hours: Shift["hours"];
      tz: string;
    }
  | { ok: false; code: "notfound" | "past" | "long" };

/**
 * Peja produži (ili skrati) jedan termin. Kasniji termini tog perioda pomjeraju se za istu razliku,
 * a radno vrijeme tog dana se produži. Uz preview ništa se ne upisuje.
 */
export async function extendBooking(id: string, minutes: number, preview: boolean): Promise<ExtendResult> {
  const s = store();
  const b = await s.getBooking(id);
  if (!b || b.status !== "confirmed") return { ok: false, code: "notfound" };
  if (Date.parse(b.ends_at) <= Date.now()) return { ok: false, code: "past" };
  const tz = (await s.getSettings()).timezone;
  const day = zonedParts(new Date(b.starts_at), tz).day;
  const d = await loadDay(day, b.barber_id);
  const plan = planShift(d, d.bookings, day, id, minutes, tz);
  if (!plan) return { ok: false, code: "long" };
  const newEnd = new Date(Date.parse(b.starts_at) + minutes * 60000).toISOString();
  const shift = { changes: plan.changes, hours: plan.hours };
  if (preview) return { ok: true, booking: { ...b, ends_at: newEnd }, ...shift, tz };

  await applyShift(b.barber_id, day, d.override?.note ?? null, shift);
  const done = (await s.setBookingEnd(id, newEnd)) ?? b;
  return { ok: true, booking: done, ...shift, tz };
}

export type Shift = {
  changes: ExtendChange[];
  /** Periodi rada prije i poslije; null kad se ne mijenjaju. */
  hours: { before: { start: string; end: string }[]; after: { start: string; end: string }[] } | null;
};

/** Ko se pomjera i kako se mijenja radno vrijeme kad termin `id` iz spiska traje `minutes`. */
function planShift(
  d: Awaited<ReturnType<typeof loadDay>>,
  bookings: Pick<Booking, "id" | "starts_at" | "ends_at">[],
  day: string,
  id: string,
  minutes: number,
  tz: string,
): Shift | null {
  const zero = zonedToUtc(day, "00:00", tz).getTime();
  const span = (x: (typeof bookings)[number]): Span => ({ id: x.id, start: (Date.parse(x.starts_at) - zero) / 60000, end: (Date.parse(x.ends_at) - zero) / 60000 });
  const plan = planExtension(bookings.map(span), d.windows ?? [], id, minutes);
  if (!plan) return null;
  const changes = plan.shifted.map((x) => {
    const cur = d.bookings.find((y) => y.id === x.id)!;
    return { booking: cur, from: cur.starts_at, to: new Date(Date.parse(cur.starts_at) + plan.delta * 60000).toISOString() };
  });
  // za prikaz po redu; upis ide obrnuto
  return { changes: changes.reverse(), hours: plan.windows ? { before: d.windows!, after: plan.windows } : null };
}

async function applyShift(barberId: string, day: string, note: string | null, shift: Shift) {
  const s = store();
  if (shift.hours) await s.saveOverride(barberId, { day, is_closed: false, windows: shift.hours.after, note });
  // od posljednjeg ka prvom, da dva termina ni na tren ne počinju u isto vrijeme
  for (const c of [...shift.changes].reverse()) {
    const length = Date.parse(c.booking.ends_at) - Date.parse(c.booking.starts_at);
    const moved = await s.moveBooking(c.booking.id, c.to, new Date(Date.parse(c.to) + length).toISOString());
    if (moved) c.booking = moved;
  }
}

/** Posle pomjeranja ažuriraj događaj u Google kalendaru. */
export async function afterMoved(b: Booking, tz: string) {
  if (!b.gcal_event_id) return;
  await gcalUpdate(b.gcal_event_id, b, tz).catch((e) => console.error("[gcal pomjeranje]", e));
}

export type ApplyResult = { cancelled: Booking[]; days: number };

/**
 * Grupno podešavanje dana jednog frizera: otvori sa zadatim periodima, zatvori (uz otkazivanje
 * zakazanih termina ako Peja to traži) ili vrati na redovni raspored.
 */
export async function applyDays(input: {
  barberId: string;
  days: string[];
  mode: "open" | "close" | "reset";
  windows?: { start: string; end: string }[];
  cancelBookings?: boolean;
  reason?: string | null;
}): Promise<ApplyResult> {
  const s = store();
  const tz = (await s.getSettings()).timezone;
  const today = todayIn(tz);
  const days = [...new Set(input.days)].filter((d) => isDay(d) && d >= today).sort();
  const windows = normalizeWindows(input.windows);
  const cancelled: Booking[] = [];
  for (const day of days) {
    if (input.mode === "open") {
      await s.saveOverride(input.barberId, { day, is_closed: false, windows, note: null });
    } else if (input.mode === "close") {
      await s.saveOverride(input.barberId, { day, is_closed: true, windows: [], note: null });
      if (input.cancelBookings) {
        const { from, to } = dayRange(day, tz);
        for (const b of await s.getBookings(from, to, { barberId: input.barberId })) {
          const done = await cancelByAdmin(b.id, input.reason);
          if (done) cancelled.push(done);
        }
      }
    } else {
      await s.deleteOverride(input.barberId, day);
    }
  }
  return { cancelled, days: days.length };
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
