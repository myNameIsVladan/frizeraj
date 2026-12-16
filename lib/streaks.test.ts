import { describe, expect, it } from "vitest";
import { computeStreaks, customerStatus } from "./streaks";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const day = (d: number, extra: object = {}) => ({
  starts_at: `2026-12-${String(d).padStart(2, "0")}T09:00:00Z`,
  ends_at: `2026-12-${String(d).padStart(2, "0")}T09:30:00Z`,
  status: "confirmed" as const,
  cancelled_by: null,
  ...extra,
});
const cancelled = (d: number) => day(d, { status: "cancelled", cancelled_by: "customer" });
const noShow = (d: number) => day(d, { status: "no_show" });

describe("nizovi otkazivanja i nedolazaka", () => {
  it("bez istorije nema nizova", () => {
    expect(computeStreaks([], NOW)).toEqual({ cancels: 0, noShows: 0 });
  });
  it("dva otkazivanja zaredom", () => {
    expect(computeStreaks([day(10), cancelled(14), cancelled(16)], NOW)).toEqual({ cancels: 2, noShows: 0 });
  });
  it("dolazak prekida niz", () => {
    expect(computeStreaks([cancelled(10), cancelled(12), day(15)], NOW)).toEqual({ cancels: 0, noShows: 0 });
  });
  it("nedolasci zaredom", () => {
    expect(computeStreaks([day(5), noShow(12), noShow(15)], NOW)).toEqual({ cancels: 0, noShows: 2 });
  });
  it("Pejino otkazivanje i budući termini se preskaču", () => {
    const byBarber = day(13, { status: "cancelled", cancelled_by: "admin" });
    const future = day(28);
    expect(computeStreaks([cancelled(10), byBarber, cancelled(14), future], NOW)).toEqual({ cancels: 2, noShows: 0 });
  });
  it("statusi za profil", () => {
    expect(customerStatus(day(28), NOW)).toBe("upcoming");
    expect(customerStatus(day(10), NOW)).toBe("done");
    expect(customerStatus(cancelled(10), NOW)).toBe("cancelled");
    expect(customerStatus(day(10, { status: "cancelled", cancelled_by: "admin" }), NOW)).toBe("cancelled_by_barber");
    expect(customerStatus(noShow(10), NOW)).toBe("no_show");
  });
});
