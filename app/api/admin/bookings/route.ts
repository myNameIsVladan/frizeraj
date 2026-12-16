import { after, NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { afterBooked, cancel, createAdminBooking } from "@/lib/booking";
import { SlotTakenError, store } from "@/lib/store";
import { zonedParts } from "@/lib/time";
import { adminBookingSchema, firstError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Ručno zakazivanje (poruka, poziv, naknadni unos). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = adminBookingSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { force, ...input } = p.data;
  try {
    const r = await createAdminBooking(input, Boolean(force));
    if (!r.ok) {
      const tz = (await store().getSettings()).timezone;
      return NextResponse.json(
        {
          error: "Preklapa se sa postojećim terminom.",
          code: r.code,
          conflicts: (r.conflicts ?? []).map((c) => ({ name: c.name, time: zonedParts(new Date(c.starts_at), tz).time })),
        },
        { status: 409 },
      );
    }
    const tz = (await store().getSettings()).timezone;
    after(() => afterBooked(r.booking, tz, false));
    return NextResponse.json({ ok: true, booking: r.booking });
  } catch (e) {
    if (e instanceof SlotTakenError) {
      return NextResponse.json({ error: "U to vrijeme već počinje drugi termin.", code: "taken" }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Upis nije uspio." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan termin." }, { status: 400 });
  const b = await cancel(id);
  if (!b) return NextResponse.json({ error: "Termin nije pronađen ili je već otkazan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
