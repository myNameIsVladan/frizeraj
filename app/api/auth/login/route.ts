import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, customerSession, fakeVerify, toPublic, USER_COOKIE, verifyPassword } from "@/lib/customer-auth";
import { store } from "@/lib/store";
import { firstError, loginSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const p = loginSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { email, password } = p.data;

  try {
    const customer = await store().getCustomerByEmail(email);
    const ok = customer ? await verifyPassword(password, customer.password_hash) : (await fakeVerify(password), false);
    if (!customer || !ok) {
      await new Promise((r) => setTimeout(r, 400));
      return NextResponse.json({ error: "Pogrešan mejl ili lozinka." }, { status: 401 });
    }
    const s = customerSession(customer.id);
    const res = NextResponse.json({ ok: true, customer: toPublic(customer) });
    res.cookies.set(USER_COOKIE, s.value, cookieOptions(s.maxAge));
    return res;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Prijava nije uspjela. Pokušaj ponovo." }, { status: 500 });
  }
}
