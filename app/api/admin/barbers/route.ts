import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { store } from "@/lib/store";
import { barberSchema, firstError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Novi frizer (bez id) ili izmjena imena i aktivnosti (sa id). Frizeri se ne brišu, samo deaktiviraju. */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = barberSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { id, ...data } = p.data;
  if (id) {
    if (data.active === false) {
      const active = (await store().getBarbers(false)).filter((b) => b.id !== id);
      if (active.length === 0) {
        return NextResponse.json({ error: "Mora ostati bar jedan aktivan frizer." }, { status: 400 });
      }
    }
    await store().updateBarber(id, data);
    return NextResponse.json({ ok: true });
  }
  const created = await store().createBarber(data.name);
  if (data.slot_minutes) await store().updateBarber(created.id, { slot_minutes: data.slot_minutes });
  return NextResponse.json({ ok: true, barber: created });
}
