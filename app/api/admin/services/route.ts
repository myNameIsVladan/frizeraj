import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { store } from "@/lib/store";
import { firstError, serviceSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

/** Nova usluga (bez id) ili izmjena postojeće (sa id). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = serviceSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { id, ...data } = p.data;
  if (id) {
    await store().updateService(id, data);
    return NextResponse.json({ ok: true });
  }
  const created = await store().createService({ name: data.name, price_eur: data.price_eur });
  return NextResponse.json({ ok: true, service: created });
}

/** Brisanje ne dira stare termine: naziv usluge ostaje upisan u njima. */
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan zapis." }, { status: 400 });
  await store().deleteService(id);
  return NextResponse.json({ ok: true });
}
