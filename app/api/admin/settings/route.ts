import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { store } from "@/lib/store";
import { firstError, settingsSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Opšta pravila: koliko unaprijed, rok otkazivanja, kad stiže upozorenje o otkazivanjima i nedolascima. */
export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const p = settingsSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  await store().saveSettings(p.data.settings);
  return NextResponse.json({ ok: true });
}
