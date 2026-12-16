import { NextResponse } from "next/server";
import { loadAvailability } from "@/lib/booking";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await loadAvailability(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Kalendar trenutno nije dostupan." }, { status: 500 });
  }
}
