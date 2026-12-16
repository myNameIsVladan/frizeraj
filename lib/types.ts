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
  created_at: string;
};

export type NewBooking = {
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
