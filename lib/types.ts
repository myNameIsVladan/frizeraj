export type Settings = {
  slot_minutes: number;
  horizon_days: number;
  min_notice_minutes: number;
  timezone: string;
  /** Do koliko minuta prije termina mušterija može sama da otkaže. */
  cancel_notice_minutes: number;
  /** Poslije koliko nedolazaka zaredom Peja dobija upozorenje (0 = isključeno). Blokiranje je uvijek ručno. */
  noshow_flag_after: number;
  /** Poslije koliko otkazivanja zaredom Peja dobija upozorenje (0 = isključeno). */
  cancel_flag_after: number;
};

export type Barber = {
  id: string;
  name: string;
  active: boolean;
  sort: number;
  /** Trajanje termina ovog frizera; null = opšte podešavanje. */
  slot_minutes: number | null;
  /** Koliko dana unaprijed se dani otvaraju sami po redovnom rasporedu (0 = samo dani koje Peja otvori). */
  auto_days_ahead: number;
  /** 0 = nema slike; raste sa svakom promjenom da browser povuče novu. */
  image_version: number;
};

export type Service = {
  id: string;
  name: string;
  price_eur: number | null;
  active: boolean;
  sort: number;
  /** 0 = nema slike; raste sa svakom promjenom da browser povuče novu. */
  image_version: number;
  /** Početna slika (statički fajl) dok nema otpremljene. */
  image_url: string | null;
};

/** Usluga za jednog frizera: uključena ili ne, i sopstvena cijena. */
export type BarberService = {
  barber_id: string;
  service_id: string;
  enabled: boolean;
  price_eur: number | null;
};

/** Jedan period rada u danu, npr. 09:00–11:00. Dan može imati više perioda. */
export type Window = { start: string; end: string };

export type WeeklyHours = {
  barber_id?: string;
  weekday: number; // 0 = nedjelja ... 6 = subota
  is_open: boolean;
  windows: Window[];
};

export type DayOverride = {
  barber_id?: string;
  day: string;
  is_closed: boolean;
  /** Periodi tog dana; prazno kad je dan zatvoren. */
  windows: Window[];
  note: string | null;
};

export type BookingStatus = "confirmed" | "cancelled" | "no_show";

export type Booking = {
  id: string;
  barber_id: string;
  starts_at: string;
  ends_at: string;
  name: string;
  phone: string | null;
  note: string | null;
  source: "web" | "admin";
  status: BookingStatus;
  service_id: string | null;
  service_name: string | null;
  service_price: number | null;
  cancelled_by: "customer" | "admin" | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  moved_from: string | null;
  moved_at: string | null;
  gcal_event_id: string | null;
  customer_id: string | null;
  email: string | null;
  created_at: string;
};

export type Customer = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  password_hash: string;
  blocked: boolean;
  blocked_reason: string | null;
  blocked_at: string | null;
  email_verified: boolean;
  verify_token_hash: string | null;
  verify_expires_at: string | null;
  verify_sent_at: string | null;
  created_at: string;
};

/** Podaci o mušteriji koji smiju do browsera (bez hasha lozinke). */
export type PublicCustomer = Pick<
  Customer,
  "id" | "first_name" | "last_name" | "email" | "phone" | "blocked" | "blocked_reason" | "email_verified"
>;

export type NewCustomer = Pick<Customer, "first_name" | "last_name" | "email" | "phone" | "password_hash"> & {
  email_verified?: boolean;
};

export type NewBooking = {
  barber_id: string;
  service_id?: string | null;
  service_name?: string | null;
  service_price?: number | null;
  customer_id?: string | null;
  email?: string | null;
  starts_at: string;
  ends_at: string;
  name: string;
  phone: string | null;
  note: string | null;
  source: "web" | "admin";
};

export type SlotStatus = "free" | "taken" | "past";

export type Slot = {
  time: string;
  startsAt: string;
  endsAt: string;
  status: SlotStatus;
  bookingId: string | null;
};
