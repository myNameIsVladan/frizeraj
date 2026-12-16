import { describe, expect, it } from "vitest";
import { addDays, weekdayOf, zonedParts, zonedToUtc } from "./time";
import { computeSlots, hoursForDay } from "./slots";
import type { WeeklyHours } from "./types";

describe("vrijeme u Podgorici", () => {
  it("zimi je UTC+1", () => {
    expect(zonedToUtc("2026-12-17", "09:00").toISOString()).toBe("2026-12-17T08:00:00.000Z");
  });
  it("ljeti je UTC+2", () => {
    expect(zonedToUtc("2027-07-01", "09:00").toISOString()).toBe("2027-07-01T07:00:00.000Z");
  });
  it("prelazak na ljetnje vrijeme", () => {
    expect(zonedToUtc("2027-03-28", "10:00").toISOString()).toBe("2027-03-28T08:00:00.000Z");
  });
  it("povratak lokalnih djelova", () => {
    expect(zonedParts(new Date("2026-12-31T23:30:00Z"))).toEqual({
      day: "2027-01-01",
      time: "00:30",
      weekday: 5,
    });
  });
  it("dodavanje dana preko kraja mjeseca", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(weekdayOf("2026-12-16")).toBe(3);
  });
});

const weekly: WeeklyHours[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
  weekday: d,
  is_open: d !== 0,
  start_time: "09:00:00",
  end_time: "12:00:00",
  break_start: "10:00:00",
  break_end: "10:30:00",
}));

describe("termini", () => {
  it("nedjelja je zatvorena, izuzetak otvara", () => {
    expect(hoursForDay("2026-12-20", weekly, null)).toBeNull();
    expect(
      hoursForDay("2026-12-20", weekly, {
        day: "2026-12-20",
        is_closed: false,
        start_time: "10:00",
        end_time: "13:00",
        note: null,
      }),
    ).toEqual({ start: "10:00", end: "13:00", breakStart: null, breakEnd: null });
  });

  it("pauza, zauzeti i prekasni termini", () => {
    const day = "2026-12-17";
    const hours = hoursForDay(day, weekly, null);
    const slots = computeSlots({
      day,
      hours,
      slotMinutes: 30,
      bookings: [{ id: "b1", starts_at: "2026-12-17T09:30:00Z", ends_at: "2026-12-17T10:00:00Z" }],
      now: new Date("2026-12-17T07:20:00Z"), // 08:20 lokalno, najranije 09:20
      minNoticeMinutes: 60,
      tz: "Europe/Podgorica",
    });
    expect(slots.map((s) => `${s.time}:${s.status}`)).toEqual([
      "09:00:past",
      "09:30:free",
      "10:30:taken", // 09:30 UTC = 10:30 lokalno
      "11:00:free",
      "11:30:free",
    ]);
    const taken = computeSlots({
      day,
      hours,
      slotMinutes: 30,
      bookings: [{ id: "b1", starts_at: "2026-12-17T09:30:00Z", ends_at: "2026-12-17T10:00:00Z" }],
      now: new Date("2026-12-16T07:40:00Z"),
      minNoticeMinutes: 60,
      tz: "Europe/Podgorica",
    });
    expect(taken.find((s) => s.time === "10:30")?.status).toBe("taken");
  });
});
