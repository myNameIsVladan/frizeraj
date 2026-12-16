import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { config, isDemo } from "./config";
import type { Booking, Customer, DayOverride, NewBooking, NewCustomer, Settings, WeeklyHours } from "./types";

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

export interface Store {
  getSettings(): Promise<Settings>;
  saveSettings(s: Partial<Settings>): Promise<void>;
  getWeekly(): Promise<WeeklyHours[]>;
  saveWeekly(rows: WeeklyHours[]): Promise<void>;
  getOverrides(fromDay: string, toDay: string): Promise<DayOverride[]>;
  saveOverride(o: DayOverride): Promise<void>;
  deleteOverride(day: string): Promise<void>;
  /** Potvrđeni termini koji se preklapaju sa [fromIso, toIso). */
  getBookings(fromIso: string, toIso: string): Promise<Booking[]>;
  getBooking(id: string): Promise<Booking | null>;
  createBooking(b: NewBooking): Promise<Booking>;
  cancelBooking(id: string): Promise<Booking | null>;
  setGcalEventId(id: string, eventId: string): Promise<void>;
  createCustomer(c: NewCustomer): Promise<Customer>;
  getCustomerByEmail(email: string): Promise<Customer | null>;
  getCustomerById(id: string): Promise<Customer | null>;
  /** Potvrđeni termini mušterije koji se ne završavaju prije fromIso. */
  getCustomerBookings(customerId: string, fromIso: string): Promise<Booking[]>;
}

/* ---------------- Supabase ---------------- */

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
    const d = this.ok(await this.db.from("settings").select("*").eq("id", 1).single());
    return d as Settings;
  }
  async saveSettings(s: Partial<Settings>) {
    this.ok(await this.db.from("settings").update(s).eq("id", 1));
  }
  async getWeekly() {
    return this.ok(await this.db.from("weekly_hours").select("*").order("weekday")) as WeeklyHours[];
  }
  async saveWeekly(rows: WeeklyHours[]) {
    this.ok(await this.db.from("weekly_hours").upsert(rows));
  }
  async getOverrides(fromDay: string, toDay: string) {
    return this.ok(
      await this.db.from("day_overrides").select("*").gte("day", fromDay).lte("day", toDay).order("day"),
    ) as DayOverride[];
  }
  async saveOverride(o: DayOverride) {
    this.ok(await this.db.from("day_overrides").upsert(o));
  }
  async deleteOverride(day: string) {
    this.ok(await this.db.from("day_overrides").delete().eq("day", day));
  }
  async getBookings(fromIso: string, toIso: string) {
    return this.ok(
      await this.db
        .from("bookings")
        .select("*")
        .eq("status", "confirmed")
        .gt("ends_at", fromIso)
        .lt("starts_at", toIso)
        .order("starts_at"),
    ) as Booking[];
  }
  async getBooking(id: string) {
    const r = await this.db.from("bookings").select("*").eq("id", id).maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async createBooking(b: NewBooking) {
    return this.ok(await this.db.from("bookings").insert(b).select("*").single()) as Booking;
  }
  async cancelBooking(id: string) {
    const r = await this.db
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "confirmed")
      .select("*")
      .maybeSingle();
    return this.ok(r) as Booking | null;
  }
  async setGcalEventId(id: string, eventId: string) {
    this.ok(await this.db.from("bookings").update({ gcal_event_id: eventId }).eq("id", id));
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
    const r = await this.db.from("customers").select("*").ilike("email", email.replace(/[%_]/g, "\\$&")).maybeSingle();
    return this.ok(r) as Customer | null;
  }
  async getCustomerById(id: string) {
    const r = await this.db.from("customers").select("*").eq("id", id).maybeSingle();
    return this.ok(r) as Customer | null;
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
}

/* ---------------- Demo (memorija) ---------------- */

type Mem = {
  settings: Settings;
  weekly: WeeklyHours[];
  overrides: Map<string, DayOverride>;
  bookings: Booking[];
  customers: Customer[];
};

function seed(): Mem {
  const weekly: WeeklyHours[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    weekday: d,
    is_open: d !== 0,
    start_time: "09:00",
    end_time: d === 6 ? "16:00" : "20:00",
    break_start: null,
    break_end: null,
  }));
  return {
    settings: { slot_minutes: 30, horizon_days: 30, min_notice_minutes: 60, timezone: "Europe/Podgorica" },
    weekly,
    overrides: new Map(),
    bookings: [],
    customers: [],
  };
}

const g = globalThis as unknown as { __frizerajMem?: Mem };

class MemoryStore implements Store {
  private get m(): Mem {
    const m = (g.__frizerajMem ??= seed());
    m.customers ??= []; // memorija sačuvana prije dodavanja naloga (samo lokalni dev)
    return m;
  }
  async getSettings() {
    return { ...this.m.settings };
  }
  async saveSettings(s: Partial<Settings>) {
    Object.assign(this.m.settings, s);
  }
  async getWeekly() {
    return this.m.weekly.map((w) => ({ ...w }));
  }
  async saveWeekly(rows: WeeklyHours[]) {
    for (const r of rows) {
      const i = this.m.weekly.findIndex((w) => w.weekday === r.weekday);
      if (i >= 0) this.m.weekly[i] = { ...r };
    }
  }
  async getOverrides(fromDay: string, toDay: string) {
    return [...this.m.overrides.values()]
      .filter((o) => o.day >= fromDay && o.day <= toDay)
      .sort((a, b) => a.day.localeCompare(b.day));
  }
  async saveOverride(o: DayOverride) {
    this.m.overrides.set(o.day, { ...o });
  }
  async deleteOverride(day: string) {
    this.m.overrides.delete(day);
  }
  async getBookings(fromIso: string, toIso: string) {
    const f = Date.parse(fromIso);
    const t = Date.parse(toIso);
    return this.m.bookings
      .filter((b) => b.status === "confirmed" && Date.parse(b.ends_at) > f && Date.parse(b.starts_at) < t)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
  async getBooking(id: string) {
    return this.m.bookings.find((b) => b.id === id) ?? null;
  }
  async createBooking(b: NewBooking) {
    if (this.m.bookings.some((x) => x.status === "confirmed" && Date.parse(x.starts_at) === Date.parse(b.starts_at))) {
      throw new SlotTakenError();
    }
    const row: Booking = {
      ...b,
      id: randomUUID(),
      customer_id: b.customer_id ?? null,
      email: b.email ?? null,
      status: "confirmed",
      gcal_event_id: null,
      created_at: new Date().toISOString(),
    };
    this.m.bookings.push(row);
    return row;
  }
  async cancelBooking(id: string) {
    const b = this.m.bookings.find((x) => x.id === id && x.status === "confirmed");
    if (!b) return null;
    b.status = "cancelled";
    return { ...b };
  }
  async setGcalEventId(id: string, eventId: string) {
    const b = this.m.bookings.find((x) => x.id === id);
    if (b) b.gcal_event_id = eventId;
  }
  async createCustomer(c: NewCustomer) {
    if (this.m.customers.some((x) => x.email.toLowerCase() === c.email.toLowerCase())) throw new EmailTakenError();
    const row: Customer = { ...c, id: randomUUID(), created_at: new Date().toISOString() };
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
  async getCustomerBookings(customerId: string, fromIso: string) {
    const f = Date.parse(fromIso);
    return this.m.bookings
      .filter((b) => b.customer_id === customerId && b.status === "confirmed" && Date.parse(b.ends_at) >= f)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
}

let instance: Store | null = null;
export function store(): Store {
  return (instance ??= isDemo ? new MemoryStore() : new SupabaseStore());
}
