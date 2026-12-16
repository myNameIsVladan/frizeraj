import { zonedParts } from "./time";

export const WD_SHORT = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];
export const WD_FULL = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
export const MON = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];
export const MON_FULL = [
  "januar", "februar", "mart", "april", "maj", "jun",
  "jul", "avgust", "septembar", "oktobar", "novembar", "decembar",
];

export function dayParts(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd };
}

/** "utorak, 17. decembar" */
export function dayLabel(day: string) {
  const { m, d, wd } = dayParts(day);
  return `${WD_FULL[wd]}, ${d}. ${MON_FULL[m - 1]}`;
}

/** "uto 17. dec" */
export function dayShort(day: string) {
  const { m, d, wd } = dayParts(day);
  return `${WD_SHORT[wd].toLowerCase()} ${d}. ${MON[m - 1]}`;
}

/** "petak 18.12. u 16:30" za poruke i prikaze; vrijeme je u zoni salona. */
export function whenLabel(iso: string) {
  const p = zonedParts(new Date(iso));
  const { m, d } = dayParts(p.day);
  return `${WD_FULL[p.weekday]} ${d}.${m}. u ${p.time}`;
}

export function addDaysLocal(day: string, n: number) {
  const { y, m, d } = dayParts(day);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function todayLocal() {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Podgorica",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return p; // en-CA daje YYYY-MM-DD
}
