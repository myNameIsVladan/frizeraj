import { NextResponse, type NextRequest } from "next/server";
import { checkPassword, COOKIE, newSessionValue } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  // mala pauza otežava pogađanje lozinke
  await new Promise((r) => setTimeout(r, 400));
  if (!checkPassword(String(body.password ?? ""))) {
    return NextResponse.json({ error: "Pogrešna lozinka." }, { status: 401 });
  }
  const s = newSessionValue();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, s.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: s.maxAge,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(COOKIE);
  return res;
}
