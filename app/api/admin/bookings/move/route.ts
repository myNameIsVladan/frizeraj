import { after, NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { afterMoved, moveBooking } from "@/lib/booking";
import { store } from "@/lib/store";
import { zonedParts } from "@/lib/time";
import { firstError, moveSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Peja pomjera termin na drugi dan ili sat. Ako se preklapa, traži potvrdu (force). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = moveSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const r = await moveBooking(p.data.id, p.data.day, p.data.time, Boolean(p.data.force));
  const tz = (await store().getSettings()).timezone;
  if (!r.ok) {
    if (r.code === "notfound") return NextResponse.json({ error: "Termin nije pronađen ili je otkazan." }, { status: 404 });
    if (r.code === "taken") return NextResponse.json({ error: "U to vrijeme već počinje drugi termin.", code: "taken" }, { status: 409 });
    return NextResponse.json(
      {
        error: "Preklapa se sa postojećim terminom.",
        code: "overlap",
        conflicts: (r.conflicts ?? []).map((c) => ({ name: c.name, time: zonedParts(new Date(c.starts_at), tz).time })),
      },
      { status: 409 },
    );
  }
  after(() => afterMoved(r.booking, tz));
  return NextResponse.json({ ok: true, from: r.from, to: r.booking.starts_at });
}
