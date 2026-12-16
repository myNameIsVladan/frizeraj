import { NextResponse, type NextRequest } from "next/server";
import { loadAvailability, pickBarber } from "@/lib/booking";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const barber = await pickBarber(req.nextUrl.searchParams.get("barber"));
    if (!barber) return NextResponse.json({ error: "Frizer nije dostupan." }, { status: 404 });
    return NextResponse.json(await loadAvailability(barber.id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Kalendar trenutno nije dostupan." }, { status: 500 });
  }
}
