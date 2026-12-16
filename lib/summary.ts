import type { Booking } from "./types";

export type Summary = {
  /** Došli: potvrđeni termini koji su prošli (podrazumijeva se da su mušterije došle). */
  done: number;
  /** Još predstoje danas. */
  upcoming: number;
  noShow: number;
  cancelled: number;
  /** Zarada od završenih termina. */
  revenue: number;
  /** Očekivana zarada od termina koji još predstoje. */
  expected: number;
  /** Završeni termini bez upisane cijene (ne ulaze u zaradu). */
  unpriced: number;
};

export const emptySummary = (): Summary => ({
  done: 0,
  upcoming: 0,
  noShow: 0,
  cancelled: 0,
  revenue: 0,
  expected: 0,
  unpriced: 0,
});

export type ReviewStatus = "done" | "upcoming" | "no_show" | "cancelled";

/**
 * Peja ne knjiži svaki termin. Termin koji je prošao broji se kao završen, osim ako je
 * označen "nije došao" ili otkazan. Zarada je zbir cijena završenih termina.
 */
export function reviewStatus(b: Pick<Booking, "status" | "ends_at">, now = Date.now()): ReviewStatus {
  if (b.status === "no_show") return "no_show";
  if (b.status === "cancelled") return "cancelled";
  return Date.parse(b.ends_at) <= now ? "done" : "upcoming";
}

export function summarize(list: Pick<Booking, "status" | "ends_at" | "service_price">[], now = Date.now()): Summary {
  const s = emptySummary();
  for (const b of list) {
    const st = reviewStatus(b, now);
    if (st === "no_show") s.noShow++;
    else if (st === "cancelled") s.cancelled++;
    else if (st === "done") {
      s.done++;
      if (b.service_price === null || b.service_price === undefined) s.unpriced++;
      else s.revenue += Number(b.service_price);
    } else {
      s.upcoming++;
      s.expected += Number(b.service_price ?? 0);
    }
  }
  s.revenue = Math.round(s.revenue * 100) / 100;
  s.expected = Math.round(s.expected * 100) / 100;
  return s;
}

export function addSummary(a: Summary, b: Summary): Summary {
  return {
    done: a.done + b.done,
    upcoming: a.upcoming + b.upcoming,
    noShow: a.noShow + b.noShow,
    cancelled: a.cancelled + b.cancelled,
    revenue: Math.round((a.revenue + b.revenue) * 100) / 100,
    expected: Math.round((a.expected + b.expected) * 100) / 100,
    unpriced: a.unpriced + b.unpriced,
  };
}
