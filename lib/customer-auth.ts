import "server-only";
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sessionSecret } from "./config";
import { store } from "./store";
import type { Customer, PublicCustomer } from "./types";

export const USER_COOKIE = "frz_user";
const DAYS = 90;

/* ---------- lozinke (scrypt) ---------- */

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) =>
    scryptCb(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, s, k] = stored.split("$");
  if (alg !== "scrypt" || !s || !k) return false;
  const expected = Buffer.from(k, "base64url");
  const got = await scrypt(password, Buffer.from(s, "base64url"));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Lažna provjera da prijava traje isto i kad mejl ne postoji. */
export async function fakeVerify(password: string) {
  await scrypt(password, Buffer.alloc(16));
}

/* ---------- sesija (potpisani kolačić) ---------- */

const sign = (payload: string) => createHmac("sha256", sessionSecret).update(payload).digest("base64url");

export function customerSession(id: string) {
  const exp = Date.now() + DAYS * 86400_000;
  const payload = `${id}.${exp}`;
  return { value: `${payload}.${sign(`cust.${payload}`)}`, maxAge: DAYS * 86400 };
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
});

export async function currentCustomer(): Promise<Customer | null> {
  if (!sessionSecret) return null;
  const v = (await cookies()).get(USER_COOKIE)?.value;
  if (!v) return null;
  const [id, exp, sig] = v.split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const good = sign(`cust.${id}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return store().getCustomerById(id);
}

export const toPublic = (c: Customer): PublicCustomer => ({
  id: c.id,
  first_name: c.first_name,
  last_name: c.last_name,
  email: c.email,
  phone: c.phone,
  blocked: c.blocked,
  blocked_reason: c.blocked_reason,
  email_verified: c.email_verified,
});
