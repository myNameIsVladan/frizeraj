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

/** .ics fajl da mušterija doda termin u svoj kalendar. */
export function icsFile(o: { title: string; startsAt: string; endsAt: string; location?: string }) {
  const f = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Frizeraj//Zakazivanje//SR",
    "BEGIN:VEVENT",
    `UID:${f(o.startsAt)}-${Math.random().toString(36).slice(2)}@frizeraj`,
    `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(o.startsAt)}`,
    `DTEND:${f(o.endsAt)}`,
    `SUMMARY:${o.title}`,
    o.location ? `LOCATION:${o.location}` : "",
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${o.title}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}
