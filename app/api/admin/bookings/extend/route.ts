import { after, NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { afterMoved, extendBooking } from "@/lib/booking";
import { firstError, extendSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Peja produži termin; preview samo pokaže šta bi se pomjerilo. */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = extendSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const r = await extendBooking(p.data.id, p.data.minutes, Boolean(p.data.preview));
  if (!r.ok) {
    const error =
      r.code === "notfound" ? "Termin nije pronađen ili je otkazan." : r.code === "past" ? "Termin je već završen." : "Raspored bi prešao ponoć.";
    return NextResponse.json({ error }, { status: r.code === "notfound" ? 404 : 409 });
  }
  const preview = Boolean(p.data.preview);
  if (!preview) after(() => Promise.all([r.booking, ...r.changes.map((c) => c.booking)].map((b) => afterMoved(b, r.tz))));
  return NextResponse.json({
    changes: r.changes.map((c) => ({
      id: c.booking.id,
      name: c.booking.name,
      phone: c.booking.phone,
      email: c.booking.email,
      from: c.from,
      to: c.to,
    })),
    hours: r.hours,
  });
}
