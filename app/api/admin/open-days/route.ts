import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { applyDays } from "@/lib/booking";
import { normalizeWindows } from "@/lib/slots";
import { firstError, openDaysSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

/**
 * Grupno podešavanje dana: otvori izabrane datume sa zadatim periodima, zatvori ih
 * (po želji otkaži i zakazane termine) ili vrati na redovni raspored.
 * Odgovor sadrži otkazane termine da Peja može da javi mušterijama.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = openDaysSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const d = p.data;
  const windows = normalizeWindows(d.windows);
  if (d.mode === "open" && windows.length === 0) {
    return NextResponse.json({ error: "Dodaj bar jedan period rada (od-do)." }, { status: 400 });
  }
  const r = await applyDays({ ...d, windows });
  return NextResponse.json({
    ok: true,
    days: r.days,
    cancelled: r.cancelled.map((b) => ({
      id: b.id,
      name: b.name,
      phone: b.phone,
      email: b.email,
      startsAt: b.starts_at,
    })),
  });
}
