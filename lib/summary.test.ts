import { describe, expect, it } from "vitest";
import { addSummary, reviewStatus, summarize } from "./summary";

const NOW = Date.parse("2026-12-20T15:00:00Z");
const b = (end: string, extra: object = {}) => ({
  status: "confirmed" as const,
  ends_at: end,
  service_price: 10 as number | null,
  ...extra,
});

describe("pregled i zarada", () => {
  it("prošao termin je završen bez ikakvog knjiženja", () => {
    expect(reviewStatus(b("2026-12-20T09:30:00Z"), NOW)).toBe("done");
    expect(reviewStatus(b("2026-12-20T17:30:00Z"), NOW)).toBe("upcoming");
  });
  it("nedolazak i otkazivanje ne ulaze u zaradu", () => {
    const s = summarize(
      [
        b("2026-12-20T09:30:00Z"),
        b("2026-12-20T10:30:00Z", { service_price: 12.5 }),
        b("2026-12-20T11:30:00Z", { status: "no_show" }),
        b("2026-12-20T12:30:00Z", { status: "cancelled" }),
        b("2026-12-20T18:00:00Z", { service_price: 8 }),
      ],
      NOW,
    );
    expect(s).toEqual({ done: 2, upcoming: 1, noShow: 1, cancelled: 1, revenue: 22.5, expected: 8, unpriced: 0 });
  });
  it("završen termin bez cijene se broji, ali ne ulazi u zaradu", () => {
    const s = summarize([b("2026-12-20T09:30:00Z", { service_price: null })], NOW);
    expect(s).toMatchObject({ done: 1, revenue: 0, unpriced: 1 });
  });
  it("zbir više frizera", () => {
    const x = summarize([b("2026-12-20T09:30:00Z")], NOW);
    const y = summarize([b("2026-12-20T09:30:00Z", { service_price: 5 })], NOW);
    expect(addSummary(x, y)).toMatchObject({ done: 2, revenue: 15 });
  });
});
