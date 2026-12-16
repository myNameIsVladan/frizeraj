import { NextResponse, type NextRequest } from "next/server";
import { loadDay, pickBarber } from "@/lib/booking";
import { isDay } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const day = req.nextUrl.searchParams.get("day");
  if (!isDay(day)) return NextResponse.json({ error: "Neispravan datum." }, { status: 400 });
  try {
    const barber = await pickBarber(req.nextUrl.searchParams.get("barber"));
    if (!barber) return NextResponse.json({ error: "Frizer nije dostupan." }, { status: 404 });
    const d = await loadDay(day, barber.id);
    // javno: samo vrijeme i da li je slobodno, bez podataka o mušterijama
    const slots = d.slots
      .filter((s) => s.status !== "past" && Date.parse(s.startsAt) > Date.now())
      .map((s) => ({ time: s.time, status: s.status }));
    return NextResponse.json({ day, open: Boolean(d.windows), slots }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Termini trenutno nisu dostupni." }, { status: 500 });
  }
}
