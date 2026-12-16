import { after, NextResponse, type NextRequest } from "next/server";
import { afterBooked, createWebBooking } from "@/lib/booking";
import { SlotTakenError, store } from "@/lib/store";
import { firstError, webBookingSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const p = webBookingSchema.safeParse(body);
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { website, ...input } = p.data;
  if (website) return NextResponse.json({ ok: true }); // bot

  try {
    const r = await createWebBooking(input);
    if (!r.ok) {
      const msg =
        r.code === "closed" ? "Taj termin ne postoji ili je dan neradni." : "Neko je upravo zauzeo taj termin. Izaberi drugi.";
      return NextResponse.json({ error: msg, code: r.code }, { status: 409 });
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
