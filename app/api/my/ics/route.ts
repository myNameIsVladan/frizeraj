import { NextResponse, type NextRequest } from "next/server";
import { barberName } from "@/lib/booking";
import { buildIcs } from "@/lib/calendar";
import { ADDRESS, MAPS_URL, PHONE } from "@/lib/kontakt";
import { currentCustomer } from "@/lib/customer-auth";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

/** .ics fajl za jedan termin mušterije (link za dodavanje u kalendar sa telefona). */
export async function GET(req: NextRequest) {
  const c = await currentCustomer().catch(() => null);
  if (!c) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const b = /^[0-9a-f-]{36}$/i.test(id) ? await store().getBooking(id) : null;
  if (!b || b.customer_id !== c.id || b.status !== "confirmed") {
    return NextResponse.json({ error: "Termin nije pronađen." }, { status: 404 });
  }
  const site = process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj";
  const who = await barberName(b.barber_id);
  const ics = buildIcs({
    uid: b.id,
    title: `${site}: ${b.service_name ?? "šišanje"}`,
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    location: ADDRESS,
    details: [who ? `Frizer: ${who}` : "", `Telefon: ${PHONE}`, `Lokacija: ${MAPS_URL}`].filter(Boolean).join("\n"),
  });
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="frizeraj-termin.ics"',
      "Cache-Control": "no-store",
    },
  });
}
