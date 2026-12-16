import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { customerEmailEnabled, sendCustomerEmail } from "./notify";
import { store } from "./store";
import type { Customer } from "./types";

const TTL_MS = 48 * 3600_000;
export const RESEND_COOLDOWN_MS = 60_000;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Pravi token, čuva njegov hash i šalje mejl sa linkom za potvrdu. */
export async function sendVerification(c: Customer, origin: string) {
  const token = randomBytes(32).toString("hex");
  await store().setVerifyToken(c.id, hashToken(token), new Date(Date.now() + TTL_MS).toISOString());
  const base = (process.env.SITE_URL || origin).replace(/\/$/, "");
  await sendCustomerEmail({
    to: c.email,
    subject: "Potvrdi mejl · Frizeraj",
    title: "Potvrda naloga",
    text: `Zdravo ${c.first_name}, potvrdi svoj mejl da bi mogao da zakazuješ termine. Link važi 48 sati.`,
    button: "Potvrdi mejl",
    url: `${base}/potvrda?token=${token}`,
  });
}

/** Bez podešenog slanja mejlova (samo lokalni demo) nalog je odmah potvrđen da bi se sajt mogao isprobati. */
export const autoVerify = (isDemo: boolean) => isDemo && !customerEmailEnabled();
