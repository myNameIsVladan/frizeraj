// Pejini kontakt podaci na jednom mjestu (sajt, zakazivanje, mejlovi, kalendar).
// Bez "server-only": koristi se i u browseru i na serveru.

export const PHONE = process.env.NEXT_PUBLIC_PHONE?.trim() || "+382 67 473 344";
export const PHONE_TEL = `tel:${PHONE.replace(/[^\d+]/g, "")}`;
export const MAPS_URL = "https://maps.app.goo.gl/cnrbfuSai2rGFWEb6?g_st=ic";
export const ADDRESS = process.env.NEXT_PUBLIC_ADDRESS?.trim() || "Nikšić";
export const SITE_URL = (process.env.SITE_URL || "https://frizeeraj.vercel.app").trim().replace(/\/$/, "");
