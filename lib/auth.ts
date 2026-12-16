import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { adminPassword, sessionSecret } from "./config";

export const COOKIE = "frz_admin";
const DAYS = 30;

const sign = (payload: string) => createHmac("sha256", sessionSecret).update(payload).digest("base64url");

function safeEq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(input: string) {
  if (!adminPassword || !sessionSecret) return false;
  const a = createHmac("sha256", "pw").update(input).digest();
  const b = createHmac("sha256", "pw").update(adminPassword).digest();
  return timingSafeEqual(a, b);
}

export function newSessionValue() {
  const exp = Date.now() + DAYS * 86400_000;
  return { value: `${exp}.${sign(`admin.${exp}`)}`, maxAge: DAYS * 86400 };
}

export async function isAdmin() {
  if (!sessionSecret) return false;
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return false;
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEq(sig, sign(`admin.${exp}`));
}
