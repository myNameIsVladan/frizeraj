import "server-only";
import { dayRange } from "./booking";
import { store } from "./store";
import { addSummary, emptySummary, reviewStatus, summarize, type ReviewStatus, type Summary } from "./summary";
import { zonedParts } from "./time";

export type ReviewItem = {
  id: string;
  time: string;
  endTime: string;
  name: string;
  phone: string | null;
  service: string | null;
  price: number | null;
  status: ReviewStatus;
  source: "web" | "admin";
};

export type ReviewBarber = {
  id: string;
  name: string;
  active: boolean;
  items: ReviewItem[];
  day: Summary;
  month: Summary;
};

/** Mjesec u kojem je dan: prvi dan i prvi dan sljedećeg mjeseca. */
function monthBounds(day: string) {
  const [y, m] = day.split("-").map(Number);
  return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) };
}

/**
 * Pregled jednog dana po frizerima: termini sa statusom i zarada. Završeno se podrazumijeva
 * čim termin prođe; Peja samo naknadno označi ko nije došao.
 */
export async function loadReview(day: string, now = Date.now()) {
  const s = store();
  const settings = await s.getSettings();
  const tz = settings.timezone;
  const { from, to } = dayRange(day, tz);
  const m = monthBounds(day);
  const statuses = ["confirmed", "no_show", "cancelled"] as const;
  const [barbers, dayBookings, monthBookings] = await Promise.all([
    s.getBarbers(true),
    s.getBookings(from, to, { statuses: [...statuses] }),
    s.getBookings(dayRange(m.from, tz).from, dayRange(m.to, tz).from, { statuses: [...statuses] }),
  ]);

  const out: ReviewBarber[] = barbers
    .map((b) => {
      const mine = dayBookings.filter((x) => x.barber_id === b.id);
      return {
        id: b.id,
        name: b.name,
        active: b.active,
        items: mine.map((x) => ({
          id: x.id,
          time: zonedParts(new Date(x.starts_at), tz).time,
          endTime: zonedParts(new Date(x.ends_at), tz).time,
          name: x.name,
          phone: x.phone,
          service: x.service_name,
          price: x.service_price,
          status: reviewStatus(x, now),
          source: x.source,
        })),
        day: summarize(mine, now),
        month: summarize(monthBookings.filter((x) => x.barber_id === b.id), now),
      };
    })
    // neaktivni frizeri se prikazuju samo ako imaju termina u tom mjesecu
    .filter((b) => b.active || b.items.length > 0 || b.month.done + b.month.upcoming + b.month.noShow > 0);

  const total = out.reduce((a, b) => addSummary(a, b.day), emptySummary());
  const monthTotal = out.reduce((a, b) => addSummary(a, b.month), emptySummary());
  return { day, barbers: out, total, monthTotal, monthFrom: m.from };
}
