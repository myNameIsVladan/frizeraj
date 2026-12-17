import { after, NextResponse, type NextRequest } from "next/server";
import { isDemo } from "@/lib/config";
import { notifyPeja } from "@/lib/notify";
import { autoVerify, sendVerification } from "@/lib/verify";
import { cookieOptions, customerSession, hashPassword, toPublic, USER_COOKIE } from "@/lib/customer-auth";
import { EmailTakenError, store } from "@/lib/store";
import { firstError, registerSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const p = registerSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { website, password, ...data } = p.data;
  if (website) return NextResponse.json({ error: "Greška." }, { status: 400 }); // bot

  try {
    const verified = autoVerify(isDemo);
    const customer = await store().createCustomer({ ...data, password_hash: await hashPassword(password), email_verified: verified });
    // obavještenje vlasniku: ko se registrovao
    after(() =>
      notifyPeja({
        subject: `Novi nalog: ${customer.first_name} ${customer.last_name}`,
        title: "👤 Novi nalog",
        lines: [`${customer.first_name} ${customer.last_name}`, `Telefon: ${customer.phone}`, `Mejl: ${customer.email}`],
      }),
    );
    if (!verified) {
      const origin = req.nextUrl.origin;
      after(() => sendVerification(customer, origin).catch((e) => console.error("[potvrda mejla]", e)));
    }
    const s = customerSession(customer.id);
    const res = NextResponse.json({ ok: true, customer: toPublic(customer) });
    res.cookies.set(USER_COOKIE, s.value, cookieOptions(s.maxAge));
    return res;
  } catch (e) {
    if (e instanceof EmailTakenError) {
      return NextResponse.json({ error: "Nalog sa tim mejlom već postoji. Prijavi se.", code: "exists" }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Pravljenje naloga nije uspjelo. Pokušaj ponovo." }, { status: 500 });
  }
}
