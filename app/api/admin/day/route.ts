import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadDay } from "@/lib/booking";
import { isDay, zonedParts } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const day = req.nextUrl.searchParams.get("day");
  if (!isDay(day)) return NextResponse.json({ error: "Neispravan datum." }, { status: 400 });
  const d = await loadDay(day);
  const now = Date.now();
  const bookings = d.bookings.map((b) => ({
    ...b,
    time: zonedParts(new Date(b.starts_at), d.tz).time,
    endTime: zonedParts(new Date(b.ends_at), d.tz).time,
    minutes: Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000),
  }));
  const slots = d.slots.map((s) => ({
    time: s.time,
    status: s.status === "past" && Date.parse(s.startsAt) > now ? "free" : s.status, // admin smije i u zadnji čas
    bookingId: s.bookingId,
  }));
  return NextResponse.json({
    day,
    hours: d.hours,
    override: d.override,
    slotMinutes: d.settings.slot_minutes,
    slots,
    bookings,
  });
}
