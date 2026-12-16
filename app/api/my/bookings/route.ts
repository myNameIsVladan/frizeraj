import { after, NextResponse, type NextRequest } from "next/server";
import { cancel } from "@/lib/booking";
import { currentCustomer } from "@/lib/customer-auth";
import { sendTelegram, telegramCancelled } from "@/lib/notify";
import { store } from "@/lib/store";
import { zonedParts } from "@/lib/time";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se.", code: "auth" }, { status: 401 });

/** Budući termini prijavljene mušterije. */
export async function GET() {
  const c = await currentCustomer().catch(() => null);
  if (!c) return deny();
  const tz = (await store().getSettings()).timezone;
  const list = await store().getCustomerBookings(c.id, new Date().toISOString());
  return NextResponse.json({
    bookings: list.map((b) => {
      const s = zonedParts(new Date(b.starts_at), tz);
      return { id: b.id, day: s.day, time: s.time, startsAt: b.starts_at, endsAt: b.ends_at, note: b.note };
    }),
  });
}

/** Mušterija otkazuje samo svoj budući termin; Peja dobija poruku. */
export async function DELETE(req: NextRequest) {
  const c = await currentCustomer().catch(() => null);
  if (!c) return deny();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan termin." }, { status: 400 });
  const b = await store().getBooking(id);
  if (!b || b.customer_id !== c.id || b.status !== "confirmed" || Date.parse(b.starts_at) < Date.now()) {
    return NextResponse.json({ error: "Termin nije pronađen." }, { status: 404 });
  }
  const done = await cancel(id);
  if (!done) return NextResponse.json({ error: "Termin je već otkazan." }, { status: 404 });
  const tz = (await store().getSettings()).timezone;
  after(() => sendTelegram(telegramCancelled(done, tz)).catch((e) => console.error("[telegram]", e)));
  return NextResponse.json({ ok: true });
}
