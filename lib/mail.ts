import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { config } from "./config";

/** Slanje preko SMTP-a (npr. Gmail sa "lozinkom za aplikaciju"). */
export const smtpEnabled = () => Boolean(config.smtpUser && config.smtpPass);

/** Mejl je podešen ako postoji SMTP ili Resend. SMTP ima prednost. */
export const mailEnabled = () => smtpEnabled() || Boolean(config.resendKey);

let transporter: Transporter | null = null;
function transport() {
  return (transporter ??= nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpPort === 465,
    auth: { user: config.smtpUser, pass: config.smtpPass },
  }));
}

/** Gmail ionako piše svoju adresu kao pošiljaoca, pa podrazumijevano koristimo nju sa imenom salona. */
const fromAddress = () =>
  config.mailFrom || (smtpEnabled() ? `${process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"} <${config.smtpUser}>` : config.resendFrom);

export async function sendMail(m: { to: string[]; subject: string; html: string; replyTo?: string }) {
  if (smtpEnabled()) {
    await transport().sendMail({ from: fromAddress(), to: m.to, subject: m.subject, html: m.html, replyTo: m.replyTo });
    return;
  }
  if (!config.resendKey) throw new Error("Mejl nije podešen (SMTP_USER i SMTP_PASS, ili RESEND_API_KEY)");
  const r = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromAddress(), to: m.to, subject: m.subject, html: m.html, reply_to: m.replyTo }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}
