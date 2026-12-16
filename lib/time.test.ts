import { describe, expect, it } from "vitest";
import { addDays, diffDays, weekdayOf, zonedParts, zonedToUtc } from "./time";
import { computeSlots, hoursForDay, normalizeWindows } from "./slots";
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
    expect(diffDays("2026-12-16", "2026-12-19")).toBe(3);
  });
});

const weekly: WeeklyHours[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
  weekday: d,
  is_open: d !== 0,
  // dva perioda: prije podne 09-10 i 10:30-12 (pauza između)
  windows: [
    { start: "09:00", end: "10:00" },
    { start: "10:30", end: "12:00" },
  ],
}));

describe("termini", () => {
  it("nedjelja je zatvorena, izuzetak otvara sa više perioda", () => {
    expect(hoursForDay("2026-12-20", weekly, null)).toBeNull();
    expect(
      hoursForDay("2026-12-20", weekly, {
        day: "2026-12-20",
        is_closed: false,
        windows: [
          { start: "15:00", end: "17:00" },
          { start: "10:00", end: "12:00" },
        ],
        note: null,
      }),
    ).toEqual([
      { start: "10:00", end: "12:00" },
      { start: "15:00", end: "17:00" },
    ]);
  });

  it("bez automatskog otvaranja dan je zatvoren osim ako ga Peja otvori", () => {
    expect(hoursForDay("2026-12-17", weekly, null, false)).toBeNull();
    expect(
      hoursForDay("2026-12-17", weekly, { day: "2026-12-17", is_closed: false, windows: [{ start: "09:00", end: "10:00" }], note: null }, false),
    ).toEqual([{ start: "09:00", end: "10:00" }]);
  });

  it("periodi koji se preklapaju se spajaju, neispravni odbacuju", () => {
    expect(
      normalizeWindows([
        { start: "09:00", end: "11:00" },
        { start: "10:30", end: "12:00" },
        { start: "14:00", end: "13:00" },
      ]),
    ).toEqual([{ start: "09:00", end: "12:00" }]);
  });

  it("pauza između perioda, zauzeti i prekasni termini", () => {
    const day = "2026-12-17";
    const windows = hoursForDay(day, weekly, null);
    const bookings = [{ id: "b1", starts_at: "2026-12-17T09:30:00Z", ends_at: "2026-12-17T10:00:00Z" }];
    const slots = computeSlots({
      day,
      windows,
      slotMinutes: 30,
      bookings,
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
  });

  it("dva kratka perioda u danu daju termine samo u tim periodima", () => {
    const slots = computeSlots({
      day: "2026-12-17",
      windows: [
        { start: "09:00", end: "10:30" },
        { start: "16:00", end: "17:00" },
      ],
      slotMinutes: 30,
      bookings: [],
      now: new Date("2026-12-16T07:00:00Z"),
      minNoticeMinutes: 60,
      tz: "Europe/Podgorica",
    });
    expect(slots.map((s) => s.time)).toEqual(["09:00", "09:30", "10:00", "16:00", "16:30"]);
  });
});
