import { NextResponse, type NextRequest } from "next/server";
import { cancelByCustomer, customerHistory, purgeIfDue } from "@/lib/booking";
import { currentCustomer } from "@/lib/customer-auth";
import { customerStatus } from "@/lib/streaks";
import { store } from "@/lib/store";
import { zonedParts } from "@/lib/time";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se.", code: "auth" }, { status: 401 });

/** Istorija i budući termini prijavljene mušterije (pola godine unazad), sa statusima. */
export async function GET() {
  const c = await currentCustomer().catch(() => null);
  if (!c) return deny();
  await purgeIfDue();
  const settings = await store().getSettings();
  const tz = settings.timezone;
  const barbers = await store().getBarbers(true);
  const now = Date.now();
  const list = await customerHistory(c.id);
  return NextResponse.json({
    cancelNoticeMinutes: settings.cancel_notice_minutes,
    bookings: list.map((b) => {
      const s = zonedParts(new Date(b.starts_at), tz);
      const status = customerStatus(b, now);
      return {
        id: b.id,
        day: s.day,
        time: s.time,
        startsAt: b.starts_at,
        endsAt: b.ends_at,
        note: b.note,
        service: b.service_name,
        barber: barbers.find((x) => x.id === b.barber_id)?.name ?? null,
        status,
        cancelReason: b.cancelled_by === "admin" ? b.cancel_reason : null,
        movedFrom: b.moved_from ? zonedParts(new Date(b.moved_from), tz) : null,
        canCancel: status === "upcoming" && Date.parse(b.starts_at) - now >= settings.cancel_notice_minutes * 60000,
      };
    }),
  });
}

/** Mušterija otkazuje svoj termin: oslobađa se termin, Peja dobija obavještenje. */
export async function DELETE(req: NextRequest) {
  const c = await currentCustomer().catch(() => null);
  if (!c) return deny();
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Neispravan termin." }, { status: 400 });
  const r = await cancelByCustomer(c, id);
  if (r.ok) return NextResponse.json({ ok: true });
  if (r.code === "late") {
    const m = r.minutes ?? 0;
    const rok = m >= 1440 && m % 1440 === 0 ? `${m / 1440} dan(a)` : m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${m} min`;
    return NextResponse.json(
      { error: `Termin može da se otkaže najkasnije ${rok} prije početka. Pozovi Peju.`, code: "late" },
      { status: 403 },
    );
  }
  if (r.code === "past") return NextResponse.json({ error: "Termin je već prošao.", code: "past" }, { status: 400 });
  return NextResponse.json({ error: "Termin nije pronađen." }, { status: 404 });
}
