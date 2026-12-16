import { after, NextResponse, type NextRequest } from "next/server";
import { afterBooked, createWebBooking, MAX_ACTIVE_BOOKINGS } from "@/lib/booking";
import { currentCustomer } from "@/lib/customer-auth";
import { SlotTakenError, store } from "@/lib/store";
import { firstError, webBookingSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const MESSAGES = {
  closed: ["Taj termin ne postoji ili je dan neradni.", 409],
  taken: ["Neko je upravo zauzeo taj termin. Izaberi drugi.", 409],
  limit: [`Možeš imati najviše ${MAX_ACTIVE_BOOKINGS} aktivna termina. Otkaži jedan u profilu.`, 403],
  blocked: ["Tvoj nalog je blokiran za zakazivanje. Pozovi Peju.", 403],
  unverified: ["Potvrdi mejl da bi mogao da zakažeš. Poslali smo ti link.", 403],
  barber: ["Izabrani frizer nije dostupan.", 400],
  service: ["Izaberi uslugu.", 400],
  overlap: ["Termin nije dostupan.", 409],
} as const;

export async function POST(req: NextRequest) {
  const p = webBookingSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { website, ...input } = p.data;
  if (website) return NextResponse.json({ ok: true }); // bot

  const customer = await currentCustomer().catch(() => null);
  if (!customer) {
    return NextResponse.json({ error: "Prijavi se da zakažeš termin.", code: "auth" }, { status: 401 });
  }

  try {
    const r = await createWebBooking({ ...input, customer });
    if (!r.ok) {
      const [error, status] = MESSAGES[r.code];
      return NextResponse.json({ error, code: r.code }, { status });
    }
    const tz = (await store().getSettings()).timezone;
    after(() => afterBooked(r.booking, tz, true));
    return NextResponse.json({
      ok: true,
      id: r.booking.id,
      startsAt: r.booking.starts_at,
      endsAt: r.booking.ends_at,
    });
  } catch (e) {
    if (e instanceof SlotTakenError) {
      return NextResponse.json({ error: MESSAGES.taken[0], code: "taken" }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Zakazivanje nije uspjelo. Pokušaj ponovo ili pozovi." }, { status: 500 });
  }
}
