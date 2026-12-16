import "server-only";
import { createSign } from "node:crypto";
import { config } from "./config";
import { zonedParts } from "./time";
import type { Booking } from "./types";

const WD = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];

export function describe(b: Booking, tz: string) {
  const s = zonedParts(new Date(b.starts_at), tz);
  const e = zonedParts(new Date(b.ends_at), tz);
  const [y, m, d] = s.day.split("-");
  return {
    when: `${WD[s.weekday]}, ${Number(d)}.${Number(m)}.${y}. u ${s.time}`,
    range: `${s.time}–${e.time}`,
    day: s.day,
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/* ---------- Mejl (Resend) ---------- */

export async function sendEmail(b: Booking, tz: string) {
  if (!config.resendKey || !config.notifyEmail) return "preskočeno";
  const d = describe(b, tz);
  const html = `
  <div style="font-family:Georgia,serif;background:#EFE4D0;padding:24px;color:#2C1E19">
    <div style="max-width:480px;margin:auto;background:#fff8ec;border:1px solid #d8c7a8;border-radius:12px;padding:24px">
      <p style="margin:0;color:#8A2338;letter-spacing:.12em;font-size:12px;text-transform:uppercase">Novi termin</p>
      <h1 style="margin:8px 0 16px;font-size:24px">${esc(b.name)}</h1>
      <p style="margin:4px 0;font-size:16px"><b>${esc(d.when)}</b> (${d.range})</p>
      ${b.phone ? `<p style="margin:4px 0;font-size:16px">Telefon: <a href="tel:${esc(b.phone)}" style="color:#8A2338">${esc(b.phone)}</a></p>` : ""}
      ${b.email ? `<p style="margin:4px 0;font-size:16px">Mejl: ${esc(b.email)}</p>` : ""}
      ${b.note ? `<p style="margin:12px 0 0;font-size:15px;color:#5a463c">Napomena: ${esc(b.note)}</p>` : ""}
    </div>
  </div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: config.resendFrom,
      to: config.notifyEmail.split(",").map((x) => x.trim()),
      subject: `Novi termin: ${b.name}, ${d.when}`,
      html,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
  return "poslato";
}

/* ---------- Telegram ---------- */

export async function sendTelegram(text: string) {
  if (!config.telegramToken || !config.telegramChatId) return "preskočeno";
  const r = await fetch(`https://api.telegram.org/bot${config.telegramToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: config.telegramChatId, text, parse_mode: "HTML" }),
  });
  if (!r.ok) throw new Error(`Telegram ${r.status}: ${await r.text()}`);
  return "poslato";
}

export function telegramCancelled(b: Booking, tz: string) {
  const d = describe(b, tz);
  return [`❌ <b>Termin otkazan</b>`, `<b>${esc(b.name)}</b>`, `${esc(d.when)}`, b.phone ? `📞 ${esc(b.phone)}` : ""]
    .filter(Boolean)
    .join("\n");
}

export function telegramNew(b: Booking, tz: string) {
  const d = describe(b, tz);
  return [
    `✂️ <b>Novi termin</b>`,
    `<b>${esc(b.name)}</b>`,
    `${esc(d.when)} (${d.range})`,
    b.phone ? `📞 ${esc(b.phone)}` : "",
    b.email ? `✉️ ${esc(b.email)}` : "",
    b.note ? `📝 ${esc(b.note)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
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

export async function gcalCreate(b: Booking, tz: string): Promise<string | null> {
  if (!gcalOn()) return null;
  const token = await googleToken();
  const r = await fetch(calUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: `✂ ${b.name}`,
      description: [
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
  email: Boolean(config.resendKey && config.notifyEmail),
  telegram: Boolean(config.telegramToken && config.telegramChatId),
  gcal: gcalOn(),
});
