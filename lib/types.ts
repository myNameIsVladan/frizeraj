export type Settings = {
  slot_minutes: number;
  horizon_days: number;
  min_notice_minutes: number;
  timezone: string;
};

export type WeeklyHours = {
  weekday: number; // 0 = nedjelja ... 6 = subota
  is_open: boolean;
  start_time: string;
  end_time: string;
  break_start: string | null;
  break_end: string | null;
};

export type DayOverride = {
  day: string;
  is_closed: boolean;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
};

export type Booking = {
  id: string;
  starts_at: string;
  ends_at: string;
  name: string;
  phone: string | null;
  note: string | null;
  source: "web" | "admin";
  status: "confirmed" | "cancelled";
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
  created_at: string;
};

/** Podaci o mušteriji koji smiju do browsera (bez hasha lozinke). */
export type PublicCustomer = Pick<Customer, "id" | "first_name" | "last_name" | "email" | "phone">;

export type NewCustomer = Pick<Customer, "first_name" | "last_name" | "email" | "phone" | "password_hash">;

export type NewBooking = {
  customer_id?: string | null;
  email?: string | null;
  starts_at: string;
  ends_at: string;
  name: string;
  phone: string | null;
  note: string | null;
  source: "web" | "admin";
};

export type DayHours = {
  start: string;
  end: string;
  breakStart: string | null;
  breakEnd: string | null;
};

export type SlotStatus = "free" | "taken" | "past";

export type Slot = {
  time: string;
  startsAt: string;
  endsAt: string;
  status: SlotStatus;
  bookingId: string | null;
};
