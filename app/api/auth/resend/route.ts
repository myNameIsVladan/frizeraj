import { NextResponse, type NextRequest } from "next/server";
import { currentCustomer } from "@/lib/customer-auth";
import { customerEmailEnabled } from "@/lib/notify";
import { RESEND_COOLDOWN_MS, sendVerification } from "@/lib/verify";

export const dynamic = "force-dynamic";

/** Ponovo šalje link za potvrdu mejla (najviše jednom u minutu). */
export async function POST(req: NextRequest) {
  const c = await currentCustomer().catch(() => null);
  if (!c) return NextResponse.json({ error: "Prijavi se.", code: "auth" }, { status: 401 });
  if (c.email_verified) return NextResponse.json({ ok: true, already: true });
  if (!customerEmailEnabled()) {
    return NextResponse.json({ error: "Slanje mejlova trenutno nije podešeno. Javi se Peji." }, { status: 503 });
  }
  if (c.verify_sent_at && Date.now() - Date.parse(c.verify_sent_at) < RESEND_COOLDOWN_MS) {
    return NextResponse.json({ error: "Link je upravo poslat. Sačekaj minut pa probaj ponovo." }, { status: 429 });
  }
  try {
    await sendVerification(c, req.nextUrl.origin);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[potvrda mejla]", e);
    return NextResponse.json({ error: "Mejl nije poslat. Pokušaj kasnije ili se javi Peji." }, { status: 500 });
  }
}
