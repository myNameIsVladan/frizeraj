import { describe, expect, it } from "vitest";
import { planExtension } from "./extend";
import { computeSlots } from "./slots";
import { toMin, zonedToUtc } from "./time";

const span = (id: string, a: string, b: string) => ({ id, start: toMin(a), end: toMin(b) });
const day = [span("a", "10:00", "10:30"), span("b", "10:30", "11:00"), span("c", "11:00", "11:30"), span("d", "12:00", "12:30")];
const full = [{ start: "09:00", end: "17:00" }];

describe("produženje termina", () => {
  it("pomjera sve kasnije i produžava radno vrijeme", () => {
    const p = planExtension(day, full, "a", 40)!;
    expect(p.shifted.map((x) => [x.id, x.start])).toEqual([["d", toMin("12:10")], ["c", toMin("11:10")], ["b", toMin("10:40")]]);
    expect(p.windows).toEqual([{ start: "09:00", end: "17:10" }]);
  });
  it("ne dira popodne poslije pauze", () => {
    const ws = [{ start: "09:00", end: "11:30" }, { start: "12:00", end: "17:00" }];
    const p = planExtension(day, ws, "a", 40)!;
    expect(p.shifted.map((x) => x.id)).toEqual(["c", "b"]);
    expect(p.windows).toEqual([{ start: "09:00", end: "11:40" }, { start: "12:00", end: "17:00" }]);
  });
  it("kratka pauza se spaja sa sljedećim periodom", () => {
    const ws = [{ start: "09:00", end: "11:55" }, { start: "12:00", end: "17:00" }];
    const p = planExtension(day, ws, "a", 40)!;
    expect(p.shifted.map((x) => x.id)).toEqual(["d", "c", "b"]);
    expect(p.windows).toEqual([{ start: "09:00", end: "17:10" }]);
  });
  it("skraćivanje nikog ne pomjera", () => {
    expect(planExtension(day, full, "a", 20)).toEqual({ delta: -10, shifted: [], windows: null });
  });
  it("broj slobodnih termina ostaje isti", () => {
    const tz = "Europe/Podgorica";
    const free = (list: typeof day, end: string) =>
      computeSlots({
        day: "2027-01-12",
        windows: [{ start: "09:00", end }],
        slotMinutes: 30,
        bookings: list.map((x) => ({
          id: x.id,
          starts_at: new Date(zonedToUtc("2027-01-12", "00:00", tz).getTime() + x.start * 60000).toISOString(),
          ends_at: new Date(zonedToUtc("2027-01-12", "00:00", tz).getTime() + x.end * 60000).toISOString(),
        })),
        now: new Date("2027-01-01T00:00:00Z"),
        minNoticeMinutes: 0,
        tz,
      }).filter((s) => s.status === "free");
    const p = planExtension(day, full, "a", 40)!;
    const after = [span("a", "10:00", "10:40"), ...p.shifted];
    expect(free(after, "17:10")).toHaveLength(free(day, "17:00").length);
    expect(free(after, "17:10").map((s) => s.time)).toContain("11:40");
  });
});
