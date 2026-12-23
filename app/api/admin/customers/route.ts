import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { HISTORY_DAYS } from "@/lib/booking";
import { computeStreaks } from "@/lib/streaks";
import { store } from "@/lib/store";
import { blockSchema, customerIdSchema, firstError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

/** Spisak mušterija sa brojem termina, otkazivanjima, nedolascima i nizovima zaredom. */
export async function GET() {
  if (!(await isAdmin())) return deny();
  const since = new Date(Date.now() - HISTORY_DAYS * 86400_000).toISOString();
  const [customers, bookings, settings] = await Promise.all([
    store().listCustomers(),
    store().getBookingsSince(since),
    store().getSettings(),
  ]);
  const byCustomer = new Map<string, typeof bookings>();
  for (const b of bookings) {
    if (!b.customer_id) continue;
    byCustomer.set(b.customer_id, [...(byCustomer.get(b.customer_id) ?? []), b]);
  }
  const now = Date.now();
  const list = customers.map((c) => {
    const mine = byCustomer.get(c.id) ?? [];
    const streaks = computeStreaks(mine, now);
    return {
      id: c.id,
      name: `${c.first_name} ${c.last_name}`,
      email: c.email,
      phone: c.phone,
      blocked: c.blocked,
      emailVerified: c.email_verified,
      blocked_reason: c.blocked_reason,
      created_at: c.created_at,
      total: mine.filter((b) => b.status !== "cancelled" || b.cancelled_by === "customer").length,
      cancelled: mine.filter((b) => b.status === "cancelled" && b.cancelled_by === "customer").length,
      noShows: mine.filter((b) => b.status === "no_show").length,
      cancelStreak: streaks.cancels,
      noShowStreak: streaks.noShows,
      flagged:
        (settings.cancel_flag_after > 0 && streaks.cancels >= settings.cancel_flag_after) ||
        (settings.noshow_flag_after > 0 && streaks.noShows >= settings.noshow_flag_after),
    };
  });
  return NextResponse.json({ customers: list });
}

/** Blokiranje i odblokiranje naloga. */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = blockSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const c = await store().getCustomerById(p.data.id);
  if (!c) return NextResponse.json({ error: "Mušterija nije pronađena." }, { status: 404 });
  await store().setCustomerBlocked(c.id, p.data.blocked, p.data.reason ?? "Blokirao Peja");
  return NextResponse.json({ ok: true });
}

/** Brisanje naloga. Termini ostaju u rasporedu, ali više nisu vezani za nalog. */
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = customerIdSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const c = await store().getCustomerById(p.data.id);
  if (!c) return NextResponse.json({ error: "Mušterija nije pronađena." }, { status: 404 });
  await store().deleteCustomer(c.id);
  return NextResponse.json({ ok: true });
}
