import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { config, isDemo } from "./config";
import { DEFAULT_SERVICES, DEFAULT_SETTINGS, defaultWeekly } from "./defaults";
import type {
  Barber,
  BarberService,
  Booking,
  BookingStatus,
  Customer,
  DayOverride,
  NewBooking,
  NewCustomer,
  Service,
  Settings,
  WeeklyHours,
  Window,
} from "./types";

export class SlotTakenError extends Error {
  constructor() {
    super("Termin je već zauzet.");
  }
}

export class EmailTakenError extends Error {
  constructor() {
    super("Nalog sa tim mejlom već postoji.");
  }
}

export type BookingQuery = { barberId?: string; statuses?: BookingStatus[] };

export interface Store {
  getSettings(): Promise<Settings>;
  saveSettings(s: Partial<Settings>): Promise<void>;

  getBarbers(all?: boolean): Promise<Barber[]>;
  createBarber(name: string): Promise<Barber>;
  updateBarber(id: string, patch: Partial<Pick<Barber, "name" | "active" | "slot_minutes" | "auto_days_ahead">>): Promise<void>;

  getServices(all?: boolean): Promise<Service[]>;
  createService(s: { name: string; price_eur: number | null }): Promise<Service>;
  updateService(id: string, patch: Partial<Pick<Service, "name" | "price_eur" | "active" | "sort">>): Promise<void>;
  deleteService(id: string): Promise<void>;
  /** Slika usluge (data URL) se čuva odvojeno; image_version na usluzi se povećava pri promjeni. */
  setServiceImage(id: string, dataUrl: string | null): Promise<void>;
  getServiceImage(id: string): Promise<string | null>;
  /** Slika frizera (data URL), isto kao slika usluge. null briše sliku. */
  setBarberImage(id: string, dataUrl: string | null): Promise<void>;
  getBarberImage(id: string): Promise<string | null>;
  /** Usluge i cijene po frizeru. Bez reda znači: uključeno, opšta cijena. */
  getBarberServices(barberId?: string): Promise<BarberService[]>;
  setBarberService(barberId: string, serviceId: string, v: { enabled: boolean; price_eur: number | null }): Promise<void>;

  getWeekly(barberId: string): Promise<WeeklyHours[]>;
  saveWeekly(barberId: string, rows: WeeklyHours[]): Promise<void>;
  getOverrides(barberId: string, fromDay: string, toDay: string): Promise<DayOverride[]>;
  saveOverride(barberId: string, o: DayOverride): Promise<void>;
  deleteOverride(barberId: string, day: string): Promise<void>;

  /** Termini koji se preklapaju sa [fromIso, toIso). Podrazumijevano samo potvrđeni. */
  getBookings(fromIso: string, toIso: string, q?: BookingQuery): Promise<Booking[]>;
  getBooking(id: string): Promise<Booking | null>;
  createBooking(b: NewBooking): Promise<Booking>;
  cancelBooking(id: string, by: "customer" | "admin", reason?: string | null): Promise<Booking | null>;
  /** Pomjera termin na novo vrijeme (isti frizer); pamti prvobitno vrijeme. */
  moveBooking(id: string, startsAt: string, endsAt: string): Promise<Booking | null>;
  /** Mijenja samo kraj termina (produženje ili skraćivanje). */
  setBookingEnd(id: string, endsAt: string): Promise<Booking | null>;
  /** Peja označi nedolazak ili ga poništi. */
  setBookingStatus(id: string, status: "confirmed" | "no_show"): Promise<Booking | null>;
  setGcalEventId(id: string, eventId: string): Promise<void>;
  /** Briše termine koji su završeni prije zadatog trenutka (čuvamo pola godine). */
  purgeOldBookings(beforeIso: string): Promise<void>;
  getBookingsSince(sinceIso: string): Promise<Booking[]>;

  createCustomer(c: NewCustomer): Promise<Customer>;
  getCustomerByEmail(email: string): Promise<Customer | null>;
  getCustomerById(id: string): Promise<Customer | null>;
  /** Upisuje hash tokena za potvrdu mejla i vrijeme slanja. */
  setVerifyToken(id: string, hash: string, expiresIso: string): Promise<void>;
  /** Potvrđuje mejl onome ko ima taj token (ako nije istekao). Token ostaje važeći do isteka, pa je ponovno otvaranje linka bezopasno. */
  verifyEmailByToken(hash: string): Promise<Customer | null>;
  updateCustomerProfile(id: string, p: { first_name: string; last_name: string; phone: string }): Promise<void>;
  listCustomers(): Promise<Customer[]>;
  setCustomerBlocked(id: string, blocked: boolean, reason: string | null): Promise<void>;
  /** Briše nalog mušterije. Termini ostaju u rasporedu (bez veze sa nalogom). */
  deleteCustomer(id: string): Promise<void>;
  /** Budući potvrđeni termini mušterije. */
  getCustomerBookings(customerId: string, fromIso: string): Promise<Booking[]>;
  /** Svi termini mušterije (svi statusi) od zadatog trenutka, najnoviji prvi. */
  getCustomerHistory(customerId: string, sinceIso: string): Promise<Booking[]>;
}

/* ---------------- Supabase ---------------- */

const hhmm = (t: unknown) => (t ? String(t).slice(0, 5) : null);

/** Stari redovi (prije migracije 0006) imaju samo od-do i pauzu; pretvori ih u periode. */
function legacyWindows(r: Record<string, unknown>): Window[] {
  const start = hhmm(r.start_time);
  const end = hhmm(r.end_time);
  if (!start || !end) return [];
  const bs = hhmm(r.break_start);
  const be = hhmm(r.break_end);
  if (bs && be && bs > start && be < end && be > bs) return [{ start, end: bs }, { start: be, end }];
  return [{ start, end }];
}

const windowsOf = (r: Record<string, unknown>): Window[] =>
  Array.isArray(r.windows) ? (r.windows as Window[]) : legacyWindows(r);

class SupabaseStore implements Store {
  private db: SupabaseClient;
  constructor() {
    this.db = createClient(config.supabaseUrl, config.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  private ok<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
    if (r.error) {
      if (r.error.code === "23505") throw new SlotTakenError();
      throw new Error(r.error.message);
    }
    return r.data;
  }

  async getSettings() {
    return this.ok(await this.db.from("settings").select("*").eq("id", 1).single()) as Settings;
  }
  async saveSettings(s: Partial<Settings>) {
    this.ok(await this.db.from("settings").update(s).eq("id", 1));
  }

  async getBarbers(all = false) {
    let q = this.db.from("barbers").select("*").order("sort").order("created_at");
    if (!all) q = q.eq("active", true);
    return (this.ok(await q) as Barber[]).map((b) => ({ ...b, image_version: b.image_version ?? 0 }));
  }
  async createBarber(name: string) {
    const list = await this.getBarbers(true);
    const b = this.ok(
      await this.db.from("barbers").insert({ name, sort: list.length }).select("*").single(),
    ) as Barber;
    this.ok(await this.db.from("weekly_hours").insert(defaultWeekly(b.id)));
    return b;
  }
  async updateBarber(id: string, patch: Partial<Pick<Barber, "name" | "active" | "slot_minutes" | "auto_days_ahead">>) {
    this.ok(await this.db.from("barbers").update(patch).eq("id", id));
  }

  async getServices(all = false) {
    let q = this.db.from("services").select("*").order("sort").order("name");
    if (!all) q = q.eq("active", true);
    const rows = this.ok(await q) as Service[];
    return rows.map((s) => ({ ...s, price_eur: s.price_eur === null ? null : Number(s.price_eur) }));
  }
  async createService(s: { name: string; price_eur: number | null }) {
    const list = await this.getServices(true);
    const r = this.ok(
      await this.db.from("services").insert({ ...s, sort: list.length + 1 }).select("*").single(),
    ) as Service;
    return { ...r, price_eur: r.price_eur === null ? null : Number(r.price_eur) };
  }
  async updateService(id: string, patch: Partial<Pick<Service, "name" | "price_eur" | "active" | "sort">>) {
    this.ok(await this.db.from("services").update(patch).eq("id", id));
  }
  async deleteService(id: string) {
    this.ok(await this.db.from("services").delete().eq("id", id));
  }
  async setServiceImage(id: string, dataUrl: string | null) {
    if (dataUrl === null) {
      this.ok(await this.db.from("service_images").delete().eq("service_id", id));
      this.ok(await this.db.from("services").update({ image_version: 0 }).eq("id", id));
      return;
    }
    this.ok(await this.db.from("service_images").upsert({ service_id: id, data: dataUrl }, { onConflict: "service_id" }));
    const cur = this.ok(await this.db.from("services").select("image_version").eq("id", id).single()) as { image_version: number };
    this.ok(await this.db.from("services").update({ image_version: cur.image_version + 1 }).eq("id", id));
  }
  async setBarberImage(id: string, dataUrl: string | null) {
    if (dataUrl === null) {
      this.ok(await this.db.from("barber_images").delete().eq("barber_id", id));
      this.ok(await this.db.from("barbers").update({ image_version: 0 }).eq("id", id));
      return;
    }
    this.ok(await this.db.from("barber_images").upsert({ barber_id: id, data: dataUrl }, { onConflict: "barber_id" }));
    const cur = this.ok(await this.db.from("barbers").select("image_version").eq("id", id).single()) as { image_version: number };
    this.ok(await this.db.from("barbers").update({ image_version: (cur.image_version ?? 0) + 1 }).eq("id", id));
  }
  async getBarberImage(id: string) {
    const r = this.ok(await this.db.from("barber_images").select("data").eq("barber_id", id).maybeSingle()) as { data: string } | null;
    return r?.data ?? null;
  }
  async getServiceImage(id: string) {
    const r = this.ok(await this.db.from("service_images").select("data").eq("service_id", id).maybeSingle()) as { data: string } | null;
    return r?.data ?? null;
  }
  async getBarberServices(barberId?: string) {
    let q = this.db.from("barber_services").select("*");
    if (barberId) q = q.eq("barber_id", barberId);
    const rows = this.ok(await q) as BarberService[];
    return rows.map((r) => ({ ...r, price_eur: r.price_eur === null ? null : Number(r.price_eur) }));
  }
  async setBarberService(barberId: string, serviceId: string, v: { enabled: boolean; price_eur: number | null }) {
    this.ok(
      await this.db
        .from("barber_services")
        .upsert({ barber_id: barberId, service_id: serviceId, ...v }, { onConflict: "barber_id,service_id" }),
    );
  }

  async getWeekly(barberId: string) {
    const rows = this.ok(
      await this.db.from("weekly_hours").select("*").eq("barber_id", barberId).order("weekday"),
    ) as Record<string, unknown>[];
    return rows.map((r) => ({
      barber_id: r.barber_id as string,
      weekday: r.weekday as number,
      is_open: r.is_open as boolean,
      windows: windowsOf(r),
    }));
  }
  async saveWeekly(barberId: string, rows: WeeklyHours[]) {
    this.ok(
      await this.db
        .from("weekly_hours")
        .upsert(
          rows.map((r) => ({ barber_id: barberId, weekday: r.weekday, is_open: r.is_open, windows: r.windows })),
          { onConflict: "barber_id,weekday" },
        ),
    );
  }
  async getOverrides(barberId: string, fromDay: string, toDay: string) {
    const rows = this.ok(
      await this.db
        .from("day_overrides")
        .select("*")
        .eq("barber_id", barberId)
        .gte("day", fromDay)
        .lte("day", toDay)
        .order("day"),
    ) as Record<string, unknown>[];
    return rows.map((r) => ({
      barber_id: r.barber_id as string,
      day: r.day as string,
      is_closed: r.is_closed as boolean,
      windows: r.is_closed ? [] : windowsOf(r),
      note: (r.note as string | null) ?? null,
    }));
  }
  async saveOverride(barberId: string, o: DayOverride) {
    this.ok(
      await this.db
        .from("day_overrides")
        .upsert(
          { barber_id: barberId, day: o.day, is_closed: o.is_closed, windows: o.windows, note: o.note },
          { onConflict: "barber_id,day" },
        ),
    );
  }
  async deleteOverride(barberId: string, day: string) {
    this.ok(await this.db.from("day_overrides").delete().eq("barber_id", barberId).eq("day", day));
  }

  async getBookings(fromIso: string, toIso: string, q: BookingQuery = {}) {
    let query = this.db
      .from("bookings")
      .select("*")
      .in("status", q.statuses ?? ["confirmed"])
      .gt("ends_at", fromIso)
      .lt("starts_at", toIso)
      .order("starts_at");
    if (q.barberId) query = query.eq("barber_id", q.barberId);
    return this.ok(await query) as Booking[];
  }
  async getBooking(id: string) {
    return this.ok(await this.db.from("bookings").select("*").eq("id", id).maybeSingle()) as Booking | null;
  }
  async createBooking(b: NewBooking) {
    return this.ok(await this.db.from("bookings").insert(b).select("*").single()) as Booking;
  }
  async cancelBooking(id: string, by: "customer" | "admin", reason?: string | null) {
    const r = await this.db
      .from("bookings")
      .update({ status: "cancelled", cancelled_by: by, cancelled_at: new Date().toISOString(), cancel_reason: reason ?? null })
      .eq("id", id)
      .eq("status", "confirmed")
      .select("*")
      .maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async moveBooking(id: string, startsAt: string, endsAt: string) {
    const cur = await this.getBooking(id);
    if (!cur || cur.status !== "confirmed") return null;
    const r = await this.db
      .from("bookings")
      .update({
        starts_at: startsAt,
        ends_at: endsAt,
        moved_from: cur.moved_from ?? cur.starts_at,
        moved_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "confirmed")
      .select("*")
      .maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async setBookingEnd(id: string, endsAt: string) {
    const r = await this.db.from("bookings").update({ ends_at: endsAt }).eq("id", id).eq("status", "confirmed").select("*").maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async setBookingStatus(id: string, status: "confirmed" | "no_show") {
    const r = await this.db
      .from("bookings")
      .update({ status })
      .eq("id", id)
      .in("status", ["confirmed", "no_show"])
      .select("*")
      .maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async setGcalEventId(id: string, eventId: string) {
    this.ok(await this.db.from("bookings").update({ gcal_event_id: eventId }).eq("id", id));
  }
  async purgeOldBookings(beforeIso: string) {
    this.ok(await this.db.from("bookings").delete().lt("ends_at", beforeIso));
  }
  async getBookingsSince(sinceIso: string) {
    return this.ok(
      await this.db.from("bookings").select("*").gte("starts_at", sinceIso).order("starts_at", { ascending: false }).limit(5000),
    ) as Booking[];
  }

  async createCustomer(c: NewCustomer) {
    const r = await this.db.from("customers").insert(c).select("*").single();
    if (r.error) {
      if (r.error.code === "23505") throw new EmailTakenError();
      throw new Error(r.error.message);
    }
    return r.data as Customer;
  }
  async getCustomerByEmail(email: string) {
    const r = await this.db.from("customers").select("*").ilike("email", email.replace(/[%_\\]/g, "\\$&")).maybeSingle();
    return this.ok(r) as Customer | null;
  }
  async getCustomerById(id: string) {
    return this.ok(await this.db.from("customers").select("*").eq("id", id).maybeSingle()) as Customer | null;
  }
  async setVerifyToken(id: string, hash: string, expiresIso: string) {
    this.ok(
      await this.db
        .from("customers")
        .update({ verify_token_hash: hash, verify_expires_at: expiresIso, verify_sent_at: new Date().toISOString() })
        .eq("id", id),
    );
  }
  async verifyEmailByToken(hash: string) {
    const r = await this.db
      .from("customers")
      .update({ email_verified: true })
      .eq("verify_token_hash", hash)
      .gt("verify_expires_at", new Date().toISOString())
      .select("*")
      .maybeSingle();
    return this.ok(r) as Customer | null;
  }
  async updateCustomerProfile(id: string, p: { first_name: string; last_name: string; phone: string }) {
    this.ok(await this.db.from("customers").update(p).eq("id", id));
  }
  async listCustomers() {
    return this.ok(await this.db.from("customers").select("*").order("created_at", { ascending: false }).limit(1000)) as Customer[];
  }
  async setCustomerBlocked(id: string, blocked: boolean, reason: string | null) {
    this.ok(
      await this.db
        .from("customers")
        .update({ blocked, blocked_reason: blocked ? reason : null, blocked_at: blocked ? new Date().toISOString() : null })
        .eq("id", id),
    );
  }
  async deleteCustomer(id: string) {
    // bookings.customer_id je "on delete set null": termini ostaju, nalog nestaje.
    this.ok(await this.db.from("customers").delete().eq("id", id));
  }
  async getCustomerBookings(customerId: string, fromIso: string) {
    return this.ok(
      await this.db
        .from("bookings")
        .select("*")
        .eq("customer_id", customerId)
        .eq("status", "confirmed")
        .gte("ends_at", fromIso)
        .order("starts_at"),
    ) as Booking[];
  }
  async getCustomerHistory(customerId: string, sinceIso: string) {
    return this.ok(
      await this.db
        .from("bookings")
        .select("*")
        .eq("customer_id", customerId)
        .gte("starts_at", sinceIso)
        .order("starts_at", { ascending: false }),
    ) as Booking[];
  }
}

/* ---------------- Demo (memorija) ---------------- */

type Mem = {
  settings: Settings;
  barbers: Barber[];
  services: Service[];
  weekly: Map<string, WeeklyHours[]>;
  overrides: Map<string, DayOverride>;
  bookings: Booking[];
  customers: Customer[];
  barberServices: BarberService[];
  images: Map<string, string>;
  barberImages: Map<string, string>;
};

function seed(): Mem {
  const peja: Barber = { id: randomUUID(), name: "Peja", active: true, sort: 0, slot_minutes: null, auto_days_ahead: 0, image_version: 0 };
  return {
    settings: { ...DEFAULT_SETTINGS },
    barbers: [peja],
    services: DEFAULT_SERVICES.map((d, i) => ({ id: randomUUID(), name: d.name, price_eur: null, active: true, sort: i + 1, image_version: 0, image_url: d.image })),
    weekly: new Map([[peja.id, defaultWeekly(peja.id)]]),
    overrides: new Map(),
    bookings: [],
    customers: [],
    barberServices: [],
    images: new Map(),
    barberImages: new Map(),
  };
}

const g = globalThis as unknown as { __frizerajMem7?: Mem };

class MemoryStore implements Store {
  private get m(): Mem {
    return (g.__frizerajMem7 ??= seed());
  }

  async getSettings() {
    return { ...this.m.settings };
  }
  async saveSettings(s: Partial<Settings>) {
    Object.assign(this.m.settings, s);
  }

  async getBarbers(all = false) {
    return this.m.barbers.filter((b) => all || b.active).sort((a, b) => a.sort - b.sort).map((b) => ({ ...b }));
  }
  async createBarber(name: string) {
    const b: Barber = { id: randomUUID(), name, active: true, sort: this.m.barbers.length, slot_minutes: null, auto_days_ahead: 0, image_version: 0 };
    this.m.barbers.push(b);
    this.m.weekly.set(b.id, defaultWeekly(b.id));
    return { ...b };
  }
  async updateBarber(id: string, patch: Partial<Pick<Barber, "name" | "active" | "slot_minutes" | "auto_days_ahead">>) {
    const b = this.m.barbers.find((x) => x.id === id);
    if (b) Object.assign(b, patch);
  }

  async getServices(all = false) {
    return this.m.services.filter((s) => all || s.active).sort((a, b) => a.sort - b.sort).map((s) => ({ ...s }));
  }
  async createService(s: { name: string; price_eur: number | null }) {
    const row: Service = { id: randomUUID(), ...s, active: true, sort: this.m.services.length + 1, image_version: 0, image_url: null };
    this.m.services.push(row);
    return { ...row };
  }
  async updateService(id: string, patch: Partial<Pick<Service, "name" | "price_eur" | "active" | "sort">>) {
    const s = this.m.services.find((x) => x.id === id);
    if (s) Object.assign(s, patch);
  }
  async deleteService(id: string) {
    this.m.services = this.m.services.filter((s) => s.id !== id);
    for (const b of this.m.bookings) if (b.service_id === id) b.service_id = null;
    this.m.barberServices = this.m.barberServices.filter((x) => x.service_id !== id);
    this.m.images.delete(id);
  }
  async setServiceImage(id: string, dataUrl: string | null) {
    const sv = this.m.services.find((x) => x.id === id);
    if (!sv) return;
    if (dataUrl === null) {
      this.m.images.delete(id);
      sv.image_version = 0;
    } else {
      this.m.images.set(id, dataUrl);
      sv.image_version += 1;
    }
  }
  async getServiceImage(id: string) {
    return this.m.images.get(id) ?? null;
  }
  async setBarberImage(id: string, dataUrl: string | null) {
    const b = this.m.barbers.find((x) => x.id === id);
    if (!b) return;
    if (dataUrl === null) {
      this.m.barberImages.delete(id);
      b.image_version = 0;
    } else {
      this.m.barberImages.set(id, dataUrl);
      b.image_version += 1;
    }
  }
  async getBarberImage(id: string) {
    return this.m.barberImages.get(id) ?? null;
  }
  async getBarberServices(barberId?: string) {
    return this.m.barberServices.filter((x) => !barberId || x.barber_id === barberId).map((x) => ({ ...x }));
  }
  async setBarberService(barberId: string, serviceId: string, v: { enabled: boolean; price_eur: number | null }) {
    const cur = this.m.barberServices.find((x) => x.barber_id === barberId && x.service_id === serviceId);
    if (cur) Object.assign(cur, v);
    else this.m.barberServices.push({ barber_id: barberId, service_id: serviceId, ...v });
  }

  async getWeekly(barberId: string) {
    return (this.m.weekly.get(barberId) ?? defaultWeekly(barberId)).map((w) => ({ ...w }));
  }
  async saveWeekly(barberId: string, rows: WeeklyHours[]) {
    const cur = this.m.weekly.get(barberId) ?? defaultWeekly(barberId);
    for (const r of rows) {
      const i = cur.findIndex((w) => w.weekday === r.weekday);
      if (i >= 0) cur[i] = { ...r, barber_id: barberId };
    }
    this.m.weekly.set(barberId, cur);
  }
  async getOverrides(barberId: string, fromDay: string, toDay: string) {
    return [...this.m.overrides.values()]
      .filter((o) => o.barber_id === barberId && o.day >= fromDay && o.day <= toDay)
      .sort((a, b) => a.day.localeCompare(b.day));
  }
  async saveOverride(barberId: string, o: DayOverride) {
    this.m.overrides.set(`${barberId}|${o.day}`, { ...o, barber_id: barberId });
  }
  async deleteOverride(barberId: string, day: string) {
    this.m.overrides.delete(`${barberId}|${day}`);
  }

  async getBookings(fromIso: string, toIso: string, q: BookingQuery = {}) {
    const f = Date.parse(fromIso);
    const t = Date.parse(toIso);
    const statuses = q.statuses ?? ["confirmed"];
    return this.m.bookings
      .filter(
        (b) =>
          statuses.includes(b.status) &&
          (!q.barberId || b.barber_id === q.barberId) &&
          Date.parse(b.ends_at) > f &&
          Date.parse(b.starts_at) < t,
      )
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((b) => ({ ...b }));
  }
  async getBooking(id: string) {
    const b = this.m.bookings.find((x) => x.id === id);
    return b ? { ...b } : null;
  }
  async createBooking(b: NewBooking) {
    if (
      this.m.bookings.some(
        (x) => x.status === "confirmed" && x.barber_id === b.barber_id && Date.parse(x.starts_at) === Date.parse(b.starts_at),
      )
    ) {
      throw new SlotTakenError();
    }
    const row: Booking = {
      ...b,
      id: randomUUID(),
      service_id: b.service_id ?? null,
      service_name: b.service_name ?? null,
      service_price: b.service_price ?? null,
      customer_id: b.customer_id ?? null,
      email: b.email ?? null,
      status: "confirmed",
      cancelled_by: null,
      cancelled_at: null,
      cancel_reason: null,
      moved_from: null,
      moved_at: null,
      gcal_event_id: null,
      created_at: new Date().toISOString(),
    };
    this.m.bookings.push(row);
    return { ...row };
  }
  async cancelBooking(id: string, by: "customer" | "admin", reason?: string | null) {
    const b = this.m.bookings.find((x) => x.id === id && x.status === "confirmed");
    if (!b) return null;
    b.status = "cancelled";
    b.cancelled_by = by;
    b.cancelled_at = new Date().toISOString();
    b.cancel_reason = reason ?? null;
    return { ...b };
  }
  async moveBooking(id: string, startsAt: string, endsAt: string) {
    const b = this.m.bookings.find((x) => x.id === id && x.status === "confirmed");
    if (!b) return null;
    if (
      this.m.bookings.some(
        (x) => x.id !== id && x.status === "confirmed" && x.barber_id === b.barber_id && Date.parse(x.starts_at) === Date.parse(startsAt),
      )
    ) {
      throw new SlotTakenError();
    }
    b.moved_from = b.moved_from ?? b.starts_at;
    b.moved_at = new Date().toISOString();
    b.starts_at = startsAt;
    b.ends_at = endsAt;
    return { ...b };
  }
  async setBookingEnd(id: string, endsAt: string) {
    const b = this.m.bookings.find((x) => x.id === id && x.status === "confirmed");
    if (!b) return null;
    b.ends_at = endsAt;
    return { ...b };
  }
  async setBookingStatus(id: string, status: "confirmed" | "no_show") {
    const b = this.m.bookings.find((x) => x.id === id && (x.status === "confirmed" || x.status === "no_show"));
    if (!b) return null;
    b.status = status;
    return { ...b };
  }
  async setGcalEventId(id: string, eventId: string) {
    const b = this.m.bookings.find((x) => x.id === id);
    if (b) b.gcal_event_id = eventId;
  }
  async purgeOldBookings(beforeIso: string) {
    const t = Date.parse(beforeIso);
    this.m.bookings = this.m.bookings.filter((b) => Date.parse(b.ends_at) >= t);
  }
  async getBookingsSince(sinceIso: string) {
    const t = Date.parse(sinceIso);
    return this.m.bookings.filter((b) => Date.parse(b.starts_at) >= t).map((b) => ({ ...b }));
  }

  async createCustomer(c: NewCustomer) {
    if (this.m.customers.some((x) => x.email.toLowerCase() === c.email.toLowerCase())) throw new EmailTakenError();
    const row: Customer = {
      ...c,
      id: randomUUID(),
      blocked: false,
      blocked_reason: null,
      blocked_at: null,
      email_verified: c.email_verified ?? false,
      verify_token_hash: null,
      verify_expires_at: null,
      verify_sent_at: null,
      created_at: new Date().toISOString(),
    };
    this.m.customers.push(row);
    return { ...row };
  }
  async getCustomerByEmail(email: string) {
    const c = this.m.customers.find((x) => x.email.toLowerCase() === email.toLowerCase());
    return c ? { ...c } : null;
  }
  async getCustomerById(id: string) {
    const c = this.m.customers.find((x) => x.id === id);
    return c ? { ...c } : null;
  }
  async setVerifyToken(id: string, hash: string, expiresIso: string) {
    const c = this.m.customers.find((x) => x.id === id);
    if (!c) return;
    c.verify_token_hash = hash;
    c.verify_expires_at = expiresIso;
    c.verify_sent_at = new Date().toISOString();
  }
  async verifyEmailByToken(hash: string) {
    const c = this.m.customers.find((x) => x.verify_token_hash === hash && x.verify_expires_at && Date.parse(x.verify_expires_at) > Date.now());
    if (!c) return null;
    c.email_verified = true;
    return { ...c };
  }
  async updateCustomerProfile(id: string, p: { first_name: string; last_name: string; phone: string }) {
    const c = this.m.customers.find((x) => x.id === id);
    if (c) Object.assign(c, p);
  }
  async listCustomers() {
    return [...this.m.customers].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((c) => ({ ...c }));
  }
  async setCustomerBlocked(id: string, blocked: boolean, reason: string | null) {
    const c = this.m.customers.find((x) => x.id === id);
    if (!c) return;
    c.blocked = blocked;
    c.blocked_reason = blocked ? reason : null;
    c.blocked_at = blocked ? new Date().toISOString() : null;
  }
  async deleteCustomer(id: string) {
    this.m.customers = this.m.customers.filter((x) => x.id !== id);
    for (const b of this.m.bookings) if (b.customer_id === id) b.customer_id = null;
  }
  async getCustomerBookings(customerId: string, fromIso: string) {
    const f = Date.parse(fromIso);
    return this.m.bookings
      .filter((b) => b.customer_id === customerId && b.status === "confirmed" && Date.parse(b.ends_at) >= f)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((b) => ({ ...b }));
  }
  async getCustomerHistory(customerId: string, sinceIso: string) {
    const t = Date.parse(sinceIso);
    return this.m.bookings
      .filter((b) => b.customer_id === customerId && Date.parse(b.starts_at) >= t)
      .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
      .map((b) => ({ ...b }));
  }
}

let instance: Store | null = null;
export function store(): Store {
  if (!isDemo && (!config.supabaseUrl || !config.supabaseKey)) {
    throw new Error("Baza nije podešena: postavi SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY u okruženju.");
  }
  return (instance ??= isDemo ? new MemoryStore() : new SupabaseStore());
}
