// Produženje jednog termina: svi poslije njega u istom periodu rada pomjeraju se za istu razliku,
// a taj period se produži, da se nijedan termin (zakazan ili slobodan) ne izgubi.
import { fromMin, toMin } from "./time";
import type { Window } from "./types";

/** Termin u minutima od ponoći. */
export type Span = { id: string; start: number; end: number };

export type ExtendPlan = {
  /** Koliko minuta se dodaje (negativno kad se termin skraćuje). */
  delta: number;
  /** Termini koji se pomjeraju, od posljednjeg ka prvom (tim redom se i upisuju). */
  shifted: Span[];
  /** Novi periodi rada za taj dan; null = ne mijenjaju se. */
  windows: Window[] | null;
};

export function planExtension(bookings: Span[], windows: Window[], id: string, minutes: number): ExtendPlan | null {
  const target = bookings.find((b) => b.id === id);
  if (!target) return null;
  const delta = minutes - (target.end - target.start);
  // skraćivanje nikog ne pomjera: mušterijama je vrijeme već javljeno
  if (delta <= 0) return { delta, shifted: [], windows: null };

  const later = bookings.filter((b) => b.id !== id && b.start >= target.end).sort((a, b) => a.start - b.start);
  const ws = windows.map((w) => ({ start: toMin(w.start), end: toMin(w.end) }));
  const i = ws.findIndex((w) => target.start >= w.start && target.start < w.end);

  if (i < 0) {
    // termin van rasporeda: pomjeri samo one koji bi se preklopili
    const shifted: Span[] = [];
    let busyUntil = target.end + delta;
    for (const b of later) {
      if (b.start >= busyUntil) break;
      shifted.push({ id: b.id, start: b.start + delta, end: b.end + delta });
      busyUntil = b.end + delta;
    }
    return { delta, shifted: shifted.reverse(), windows: null };
  }

  // period se produžava; ako time dohvati sljedeći (pauza kraća od dodatka), spajaju se
  let j = i;
  while (j + 1 < ws.length && ws[j].end + delta > ws[j + 1].start) j++;
  const limit = ws[j].end;
  const shifted = later
    .filter((b) => b.start < limit)
    .map((b) => ({ id: b.id, start: b.start + delta, end: b.end + delta }))
    .reverse();
  const end = limit + delta;
  const lastEnd = Math.max(target.end + delta, ...shifted.map((b) => b.end), end);
  if (lastEnd > 23 * 60 + 59) return null;
  const merged = { start: ws[i].start, end };
  const next = [...ws.slice(0, i), merged, ...ws.slice(j + 1)];
  return { delta, shifted, windows: next.map((w) => ({ start: fromMin(w.start), end: fromMin(w.end) })) };
}
