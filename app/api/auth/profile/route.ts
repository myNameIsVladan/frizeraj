import { NextResponse, type NextRequest } from "next/server";
import { currentCustomer, toPublic } from "@/lib/customer-auth";
import { store } from "@/lib/store";
import { firstError, profileSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Mušterija mijenja ime, prezime i telefon. Mejl je njen identitet pa se ne mijenja. */
export async function PATCH(req: NextRequest) {
  const c = await currentCustomer().catch(() => null);
  if (!c) return NextResponse.json({ error: "Prijavi se.", code: "auth" }, { status: 401 });
  const p = profileSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  await store().updateCustomerProfile(c.id, p.data);
  return NextResponse.json({ ok: true, customer: toPublic({ ...c, ...p.data }) });
}
