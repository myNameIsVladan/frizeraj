import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { store } from "@/lib/store";
import { barberServiceSchema, firstError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Da li frizer nudi uslugu i po kojoj cijeni (prazno = opšta cijena usluge). Odmah se vidi na sajtu. */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = barberServiceSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  await store().setBarberService(p.data.barberId, p.data.serviceId, {
    enabled: p.data.enabled,
    price_eur: p.data.price_eur,
  });
  return NextResponse.json({ ok: true });
}
