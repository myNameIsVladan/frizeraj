import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadDayStates, pickBarber } from "@/lib/booking";
import { diffDays, isDay } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Stanje svakog dana u rasponu (najviše 62 dana): otvoreno/zatvoreno, periodi, broj zakazanih. */
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const from = q.get("from");
  const to = q.get("to");
  if (!isDay(from) || !isDay(to) || diffDays(from, to) < 0 || diffDays(from, to) > 62) {
    return NextResponse.json({ error: "Neispravan raspon datuma." }, { status: 400 });
  }
  const barber = await pickBarber(q.get("barber"));
  if (!barber) return NextResponse.json({ error: "Frizer nije pronađen." }, { status: 404 });
  return NextResponse.json({ days: await loadDayStates(barber.id, from, to) });
}
