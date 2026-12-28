import { after, NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { afterBooked, afterMoved, cancelByAdmin, createAdminBooking, markNoShow, type Shift } from "@/lib/booking";
import { SlotTakenError, store } from "@/lib/store";
import { zonedParts } from "@/lib/time";
import { adminBookingSchema, firstError, statusSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

/** Ručno zakazivanje (poruka, poziv, naknadni upis). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = adminBookingSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { force, confirmShift, ...input } = p.data;
  try {
    const r = await createAdminBooking(input, Boolean(force), Boolean(confirmShift));
    const tz = (await store().getSettings()).timezone;
    const list = (s: Shift) =>
      s.changes.map((c) => ({ id: c.booking.id, name: c.booking.name, phone: c.booking.phone, email: c.booking.email, from: c.from, to: c.to }));
    if (!r.ok) {
      if (r.code === "shift") return NextResponse.json({ code: "shift", changes: list(r.shift), hours: r.shift.hours }, { status: 409 });
      if (r.code === "long") return NextResponse.json({ error: "Raspored bi prešao ponoć." }, { status: 409 });
      if (r.code === "barber") return NextResponse.json({ error: "Frizer nije pronađen." }, { status: 400 });
      return NextResponse.json(
        {
          error: "Preklapa se sa postojećim terminom.",
          code: r.code,
          conflicts: (r.conflicts ?? []).map((c) => ({ name: c.name, time: zonedParts(new Date(c.starts_at), tz).time })),
        },
        { status: 409 },
      );
    }
    const moved = r.shift?.changes.map((c) => c.booking) ?? [];
    after(() => Promise.all([afterBooked(r.booking, tz, false), ...moved.map((b) => afterMoved(b, tz))]));
    return NextResponse.json({ ok: true, booking: r.booking, changes: r.shift ? list(r.shift) : [] });
  } catch (e) {
    if (e instanceof SlotTakenError) {
      return NextResponse.json({ error: "U to vrijeme već počinje drugi termin.", code: "taken" }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Upis nije uspio." }, { status: 500 });
  }
}

/** Peja otkazuje termin (uz razlog koji vidi i mušterija): oslobađa se i briše iz Google kalendara. */
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan termin." }, { status: 400 });
  const reason = (req.nextUrl.searchParams.get("reason") ?? "").slice(0, 200);
  const b = await cancelByAdmin(id, reason);
  if (!b) return NextResponse.json({ error: "Termin nije pronađen ili je već otkazan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Označi nedolazak ili ga poništi. Posle niza nedolazaka Peja dobija upozorenje; blokira ručno. */
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = statusSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const r = await markNoShow(p.data.id, p.data.status === "no_show");
  if (!r.booking) return NextResponse.json({ error: "Termin nije pronađen." }, { status: 404 });
  return NextResponse.json({ ok: true, flagged: r.flagged });
}
