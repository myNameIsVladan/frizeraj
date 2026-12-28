import "server-only";
import { createSign } from "node:crypto";
import { config } from "./config";
import { mailEnabled, sendMail } from "./mail";
import { zonedParts } from "./time";
import { MAPS_URL, PHONE, PHONE_TEL, SITE_URL } from "./kontakt";
import type { Booking } from "./types";

const WD = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];

export function describe(b: Pick<Booking, "starts_at" | "ends_at">, tz: string) {
  const s = zonedParts(new Date(b.starts_at), tz);
  const e = zonedParts(new Date(b.ends_at), tz);
  const [y, m, d] = s.day.split("-");
  return {
    when: `${WD[s.weekday]}, ${Number(d)}.${Number(m)}.${y}. u ${s.time}`,
    range: `${s.time}–${e.time}`,
    day: s.day,
  };
}

const contactFooter = `<p style="margin:20px 0 0;padding-top:14px;border-top:1px dashed #d8c7a8;font-size:14px;color:#5a463c">Frizeraj by Peja, Nikšić<br>Telefon: <a href="${PHONE_TEL}" style="color:#3D7A59">${PHONE}</a><br><a href="${MAPS_URL}" style="color:#3D7A59">Lokacija na mapi</a></p>`;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Linije sa podacima o terminu, za mejl i Telegram. */
export function bookingLines(b: Booking, tz: string, barberName?: string) {
  const d = describe(b, tz);
  return [
    b.name,
    `${d.when} (${d.range})`,
    barberName ? `Frizer: ${barberName}` : "",
    b.service_name ? `Usluga: ${b.service_name}` : "",
    b.phone ? `Telefon: ${b.phone}` : "",
    b.email ? `Mejl: ${b.email}` : "",
    b.note ? `Napomena: ${b.note}` : "",
  ].filter(Boolean);
}

/** Link do admin panela u obavještenjima, ako je postavljen SITE_URL (npr. https://frizeraj.com). */
export const adminLinkLine = () => {
  const u = (process.env.SITE_URL || "").trim().replace(/\/$/, "");
  return u ? `Admin: ${u}/admin` : "";
};

/* ---------- Obavještenje Peji: mejl + Telegram ---------- */

export type Notice = { subject: string; title: string; lines: string[] };

async function sendEmail(n: Notice) {
  if (!mailEnabled() || !config.notifyEmail) return;
  const rows = n.lines
    .map((l, i) =>
      i === 0
        ? `<h1 style="margin:8px 0 12px;font-size:24px">${esc(l)}</h1>`
        : `<p style="margin:4px 0;font-size:16px">${esc(l)}</p>`,
    )
    .join("");
  const html = `
  <div style="font-family:Georgia,serif;background:#EFE4D0;padding:24px;color:#2C1E19">
    <div style="max-width:480px;margin:auto;background:#fff8ec;border:1px solid #d8c7a8;border-radius:12px;padding:24px">
      <p style="margin:0 0 14px"><img src="${SITE_URL}/logo/rijec-kafena.png" alt="Frizeraj by Peja" width="160" style="display:block;height:auto;border:0"></p>
      <p style="margin:0;color:#3D7A59;letter-spacing:.12em;font-size:12px;text-transform:uppercase">${esc(n.title)}</p>
      ${rows}
      ${contactFooter}
    </div>
  </div>`;
  await sendMail({
    to: config.notifyEmail.split(",").map((x) => x.trim()),
    subject: n.subject,
    html,
  });
}

async function sendTelegram(n: Notice) {
  if (!config.telegramToken || !config.telegramChatId) return;
  const [first, ...rest] = n.lines;
  const text = [`<b>${esc(n.title)}</b>`, `<b>${esc(first ?? "")}</b>`, ...rest.map(esc)].join("\n");
  const r = await fetch(`https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: config.telegramChatId, text, parse_mode: "HTML" }),
  });
  if (!r.ok) throw new Error(`Telegram ${r.status}: ${await r.text()}`);
}

/** Šalje i mejl i Telegram; greška jednog kanala ne zaustavlja drugi. */
export async function notifyPeja(n: Notice) {
  const res = await Promise.allSettled([sendEmail(n), sendTelegram(n)]);
  for (const r of res) if (r.status === "rejected") console.error("[obavještenje]", r.reason);
}

/* ---------- Mejl mušteriji (potvrda naloga) ---------- */

export const customerEmailEnabled = () => mailEnabled();

/** Mejl jednoj mušteriji sa dugmetom/linkom (potvrda naloga). */
export async function sendCustomerEmail(o: { to: string; subject: string; title: string; text: string; button: string; url: string }) {
  if (!mailEnabled()) throw new Error("Mejl nije podešen");
  const html = `
  <div style="font-family:Georgia,serif;background:#EFE4D0;padding:24px;color:#2C1E19">
    <div style="max-width:480px;margin:auto;background:#fff8ec;border:1px solid #d8c7a8;border-radius:12px;padding:24px">
      <p style="margin:0 0 14px"><img src="${SITE_URL}/logo/rijec-kafena.png" alt="Frizeraj by Peja" width="160" style="display:block;height:auto;border:0"></p>
      <p style="margin:0;color:#3D7A59;letter-spacing:.12em;font-size:12px;text-transform:uppercase">${esc(o.title)}</p>
      <p style="margin:12px 0 20px;font-size:16px;line-height:1.5">${esc(o.text)}</p>
      <p style="margin:0 0 20px"><a href="${esc(o.url)}" style="display:inline-block;background:#3D7A59;color:#fff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:bold">${esc(o.button)}</a></p>
      <p style="margin:0;font-size:13px;color:#5a463c">Ako dugme ne radi, otvori ovaj link: <br><span style="word-break:break-all">${esc(o.url)}</span></p>
      ${contactFooter}
    </div>
  </div>`;
  await sendMail({ to: [o.to], subject: o.subject, html });
}

/** Mušteriji javlja novo vrijeme termina. Vraća false ako mejl nije mogao da se pošalje. */
export async function mailNewTime(b: Booking, fromIso: string, tz: string): Promise<boolean> {
  if (!b.email || !mailEnabled()) return false;
  const was = zonedParts(new Date(fromIso), tz).time;
  try {
    await sendCustomerEmail({
      to: b.email,
      subject: "Tvoj termin je pomjeren",
      title: "Novo vrijeme termina",
      text: `Zbog promjene rasporeda tvoj termin je sada ${describe(b, tz).when} (bio je u ${was}). Ako ti ne odgovara, otkaži ga na sajtu ili nas pozovi na ${PHONE}.`,
      button: "Moji termini",
      url: `${SITE_URL}/profil`,
    });
    return true;
  } catch (e) {
    console.error("[mejl o pomjeranju]", e);
    return false;
  }
}

/* ---------- Google kalendar (servisni nalog) ---------- */

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");
let cachedToken: { token: string; exp: number } | null = null;

async function googleToken() {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: config.googleEmail,
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${b64url(signer.sign(config.googleKey))}`;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!r.ok) throw new Error(`Google token ${r.status}: ${await r.text()}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

const gcalOn = () => Boolean(config.googleEmail && config.googleKey && config.googleCalendarId);
const calUrl = () =>
  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.googleCalendarId)}/events`;

export async function gcalCreate(b: Booking, tz: string, barberName?: string): Promise<string | null> {
  if (!gcalOn()) return null;
  const token = await googleToken();
  const r = await fetch(calUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: `✂ ${b.name}${b.service_name ? ` · ${b.service_name}` : ""}`,
      description: [
        barberName ? `Frizer: ${barberName}` : null,
        b.phone ? `Telefon: ${b.phone}` : null,
        b.email ? `Mejl: ${b.email}` : null,
        b.note ? `Napomena: ${b.note}` : null,
        b.source === "admin" ? "Unio ručno" : "Zakazano preko sajta",
      ]
        .filter(Boolean)
        .join("\n"),
      start: { dateTime: b.starts_at, timeZone: tz },
      end: { dateTime: b.ends_at, timeZone: tz },
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 15 }] },
    }),
  });
  if (!r.ok) throw new Error(`Google kalendar ${r.status}: ${await r.text()}`);
  return ((await r.json()) as { id: string }).id;
}

/** Pomjeren termin: novo vrijeme u istom događaju. */
export async function gcalUpdate(eventId: string, b: Booking, tz: string) {
  if (!gcalOn() || !eventId) return;
  const token = await googleToken();
  const r = await fetch(`${calUrl()}/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ start: { dateTime: b.starts_at, timeZone: tz }, end: { dateTime: b.ends_at, timeZone: tz } }),
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`Google kalendar izmjena ${r.status}`);
}

export async function gcalDelete(eventId: string) {
  if (!gcalOn() || !eventId) return;
  const token = await googleToken();
  const r = await fetch(`${calUrl()}/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) {
    throw new Error(`Google kalendar brisanje ${r.status}`);
  }
}

export const integrations = () => ({
  email: Boolean(mailEnabled() && config.notifyEmail),
  telegram: Boolean(config.telegramToken && config.telegramChatId),
  gcal: gcalOn(),
});
