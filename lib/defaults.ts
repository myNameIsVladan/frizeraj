import type { Settings, WeeklyHours } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  slot_minutes: 30,
  horizon_days: 30,
  min_notice_minutes: 60,
  timezone: "Europe/Podgorica",
  cancel_notice_minutes: 120,
  noshow_flag_after: 2,
  cancel_flag_after: 2,
};

/** Početno radno vrijeme novog frizera: pon-pet 9-20, subota 9-16, nedjelja ne radi. */
export function defaultWeekly(barberId: string): WeeklyHours[] {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    barber_id: barberId,
    weekday: d,
    is_open: d !== 0,
    start_time: "09:00",
    end_time: d === 6 ? "16:00" : "20:00",
    break_start: null,
    break_end: null,
  }));
}

export const DEFAULT_SERVICES: { name: string; image: string }[] = [
  { name: "Obično šišanje", image: "/usluge/obicno-sisanje.jpg" },
  { name: "Fade", image: "/usluge/fade.jpg" },
  { name: "Brada", image: "/usluge/brada.jpg" },
  { name: "Šišanje + brada", image: "/usluge/sisanje-brada.jpg" },
];
