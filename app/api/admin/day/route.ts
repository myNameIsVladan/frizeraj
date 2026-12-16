import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { customerStreaks, dayRange, loadDay, pickBarber, purgeIfDue } from "@/lib/booking";
import { store } from "@/lib/store";
import { isDay, zonedParts } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const day = req.nextUrl.searchParams.get("day");
  if (!isDay(day)) return NextResponse.json({ error: "Neispravan datum." }, { status: 400 });
  const barber = await pickBarber(req.nextUrl.searchParams.get("barber"));
  if (!barber) return NextResponse.json({ error: "Frizer nije pronađen." }, { status: 404 });
  await purgeIfDue();

  const d = await loadDay(day, barber.id);
  const { from, to } = dayRange(day, d.tz);
  // admin vidi i nedolaske, ne samo potvrđene termine
  const all = await store().getBookings(from, to, { barberId: barber.id, statuses: ["confirmed", "no_show"] });

  // upozorenja po mušteriji: nizovi otkazivanja/nedolazaka i blokada
  const flags: Record<string, { cancels: number; noShows: number; blocked: boolean }> = {};
  for (const id of new Set(all.map((b) => b.customer_id).filter((x): x is string => Boolean(x)))) {
    const [streaks, customer] = await Promise.all([customerStreaks(id), store().getCustomerById(id)]);
    flags[id] = { ...streaks, blocked: Boolean(customer?.blocked) };
  }

  const now = Date.now();
  const bookings = all.map((b) => ({
    ...b,
    time: zonedParts(new Date(b.starts_at), d.tz).time,
    endTime: zonedParts(new Date(b.ends_at), d.tz).time,
    minutes: Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000),
    started: Date.parse(b.starts_at) <= now,
  }));
  const slots = d.slots.map((s) => ({
    time: s.time,
    status: s.status === "past" && Date.parse(s.startsAt) > now ? "free" : s.status, // admin smije i u zadnji čas
    bookingId: s.bookingId,
  }));
  return NextResponse.json({
    day,
    barberId: barber.id,
    windows: d.windows ?? [],
    override: d.override,
    slotMinutes: d.settings.slot_minutes,
    slots,
    bookings,
    flags,
  });
}
