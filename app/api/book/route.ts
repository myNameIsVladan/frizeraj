import { after, NextResponse, type NextRequest } from "next/server";
import { afterBooked, createWebBooking, MAX_ACTIVE_BOOKINGS } from "@/lib/booking";
import { currentCustomer } from "@/lib/customer-auth";
import { SlotTakenError, store } from "@/lib/store";
import { firstError, webBookingSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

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
      const msg =
        r.code === "closed"
          ? "Taj termin ne postoji ili je dan neradni."
          : r.code === "limit"
            ? `Možeš imati najviše ${MAX_ACTIVE_BOOKINGS} aktivna termina. Otkaži jedan u „Moji termini“.`
            : "Neko je upravo zauzeo taj termin. Izaberi drugi.";
      return NextResponse.json({ error: msg, code: r.code }, { status: r.code === "limit" ? 403 : 409 });
    }
    const tz = (await store().getSettings()).timezone;
    after(() => afterBooked(r.booking, tz, true));
    return NextResponse.json({ ok: true, id: r.booking.id, startsAt: r.booking.starts_at, endsAt: r.booking.ends_at });
  } catch (e) {
    if (e instanceof SlotTakenError) {
      return NextResponse.json({ error: "Neko je upravo zauzeo taj termin. Izaberi drugi.", code: "taken" }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Zakazivanje nije uspjelo. Pokušaj ponovo ili pozovi." }, { status: 500 });
  }
}
