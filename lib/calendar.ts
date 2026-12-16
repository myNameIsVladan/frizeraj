// Dodavanje termina u kalendar mušterije: Google link i .ics fajl (Apple, Outlook, ostali).
// Bez "server-only": koristi se i u browseru i na serveru.

export type CalEvent = {
  title: string;
  startsAt: string; // ISO, UTC
  endsAt: string;
  location?: string;
  details?: string;
};

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function googleCalendarUrl(e: CalEvent) {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${stamp(e.startsAt)}/${stamp(e.endsAt)}`,
  });
  if (e.details) p.set("details", e.details);
  if (e.location) p.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => `\\${m}`).replace(/\r?\n/g, "\\n");

/** .ics sa dva podsjetnika: dan ranije i sat ranije. */
export function buildIcs(e: CalEvent & { uid: string }) {
  const alarm = (trigger: string, text: string) =>
    ["BEGIN:VALARM", `TRIGGER:${trigger}`, "ACTION:DISPLAY", `DESCRIPTION:${esc(text)}`, "END:VALARM"];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Frizeraj//Zakazivanje//SR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@frizeraj`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(e.startsAt)}`,
    `DTEND:${stamp(e.endsAt)}`,
    `SUMMARY:${esc(e.title)}`,
    e.location ? `LOCATION:${esc(e.location)}` : "",
    e.details ? `DESCRIPTION:${esc(e.details)}` : "",
    ...alarm("-P1D", `Sjutra: ${e.title}`),
    ...alarm("-PT1H", `Za sat: ${e.title}`),
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}
