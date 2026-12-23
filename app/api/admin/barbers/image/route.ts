import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { store } from "@/lib/store";
import { firstError, imageSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

/** Postavlja sliku frizera (browser je već smanji na ~720 px). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = imageSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const barbers = await store().getBarbers(true);
  if (!barbers.some((b) => b.id === p.data.id)) return NextResponse.json({ error: "Frizer nije pronađen." }, { status: 404 });
  await store().setBarberImage(p.data.id, p.data.data);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan zapis." }, { status: 400 });
  await store().setBarberImage(id, null);
  return NextResponse.json({ ok: true });
}
