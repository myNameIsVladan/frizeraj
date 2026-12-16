import type { Booking } from "./types";

export type Streaks = {
  /** Otkazivanja mušterije zaredom (od posljednjeg termina unazad). */
  cancels: number;
  /** Nedolasci zaredom. */
  noShows: number;
};

type Outcome = "ok" | "cancel" | "noshow" | null;

function outcome(b: Pick<Booking, "status" | "cancelled_by" | "ends_at">, now: number): Outcome {
  if (b.status === "no_show") return "noshow";
  if (b.status === "cancelled") return b.cancelled_by === "customer" ? "cancel" : null; // Pejino otkazivanje ne ide mušteriji u minus
  return Date.parse(b.ends_at) <= now ? "ok" : null; // budući termin se ne računa
}

/**
 * Nizovi se računaju iz istorije, pa nema brojača koji bi se razišli sa stvarnošću:
 * dolazak prekida niz, a Pejino otkazivanje i budući termini se preskaču.
 */
export function computeStreaks(
  history: Pick<Booking, "status" | "cancelled_by" | "ends_at" | "starts_at">[],
  now = Date.now(),
): Streaks {
  const sorted = [...history].sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const seq = sorted.map((b) => outcome(b, now)).filter((o): o is Exclude<Outcome, null> => o !== null);
  const first = seq[0];
  if (!first || first === "ok") return { cancels: 0, noShows: 0 };
  let n = 0;
  for (const o of seq) {
    if (o !== first) break;
    n++;
  }
  return first === "cancel" ? { cancels: n, noShows: 0 } : { cancels: 0, noShows: n };
}

/** Status koji vidi mušterija na profilu. */
export type CustomerStatus = "upcoming" | "done" | "cancelled" | "cancelled_by_barber" | "no_show";

export function customerStatus(
  b: Pick<Booking, "status" | "cancelled_by" | "ends_at">,
  now = Date.now(),
): CustomerStatus {
  if (b.status === "no_show") return "no_show";
  if (b.status === "cancelled") return b.cancelled_by === "customer" ? "cancelled" : "cancelled_by_barber";
  return Date.parse(b.ends_at) <= now ? "done" : "upcoming";
}

export const STATUS_LABEL: Record<CustomerStatus, string> = {
  upcoming: "Zakazano",
  done: "Završeno",
  cancelled: "Otkazano",
  cancelled_by_barber: "Otkazao frizer",
  no_show: "Nije došao",
};
