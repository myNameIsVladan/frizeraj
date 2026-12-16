// Javljanje mušteriji kad Peja otkaže ili pomjeri termin: linkovi za poziv, SMS, WhatsApp, Viber i mejl
// sa gotovom porukom. Bez "server-only": koristi se u admin panelu u browseru.

export type ContactPerson = { name: string; phone: string | null; email: string | null };

/**
 * Broj u međunarodnom obliku bez plusa (za WhatsApp i Viber). Crnogorski brojevi bez pozivnog
 * dobijaju 382: "067 123 456" i "67123456" postaju "38267123456".
 */
export function intlPhone(raw: string | null | undefined, cc = "382"): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = cc + d.slice(1);
  else if (d.length <= 9) d = cc + d;
  d = d.replace(/\D/g, "");
  return d.length >= 9 && d.length <= 15 ? d : null;
}

export type ContactLink = { key: "call" | "sms" | "whatsapp" | "viber" | "mail"; label: string; href: string };

export function contactLinks(p: ContactPerson, message: string, subject = "Tvoj termin"): ContactLink[] {
  const out: ContactLink[] = [];
  const n = intlPhone(p.phone);
  const text = encodeURIComponent(message);
  if (n) {
    out.push({ key: "call", label: "Pozovi", href: `tel:+${n}` });
    out.push({ key: "sms", label: "SMS", href: `sms:+${n}?&body=${text}` });
    out.push({ key: "whatsapp", label: "WhatsApp", href: `https://wa.me/${n}?text=${text}` });
    out.push({ key: "viber", label: "Viber", href: `viber://chat?number=%2B${n}` });
  }
  if (p.email) {
    out.push({ key: "mail", label: "Mejl", href: `mailto:${p.email}?subject=${encodeURIComponent(subject)}&body=${text}` });
  }
  return out;
}

/** Poruke sa {ime} i {kad}, koje se popunjavaju za svaku mušteriju posebno. */
export const MESSAGES = {
  cancel: (site: string, reason?: string | null) =>
    `Zdravo {ime}, ovdje Peja (${site}). Nažalost, iskrsnulo mi je nešto pa moram da otkažem tvoj termin ({kad}).` +
    `${reason ? ` ${reason}.` : ""} Izvini zbog neprijatnosti, javi mi se da dogovorimo novi termin.`,
  move: (site: string, to: string) =>
    `Zdravo {ime}, ovdje Peja (${site}). Moram da pomjerim tvoj termin sa ({kad}) na ${to}. ` +
    `Ako ti to ne odgovara, javi mi pa ćemo naći drugo vrijeme. Hvala na razumijevanju!`,
  general: (site: string) => `Zdravo {ime}, ovdje Peja (${site}). Javljam se u vezi tvog termina ({kad}). `,
};

export const firstName = (full: string) => full.trim().split(/\s+/)[0] || full;

export const fill = (template: string, p: { name: string; when: string }) =>
  template.replaceAll("{ime}", firstName(p.name)).replaceAll("{kad}", p.when);
