import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadReview } from "@/lib/review";
import { isDay } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Pregled dana po frizerima: ko je došao, ko nije, zarada za dan i za mjesec. */
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Prijavi se." }, { status: 401 });
  const day = req.nextUrl.searchParams.get("day");
  if (!isDay(day)) return NextResponse.json({ error: "Neispravan datum." }, { status: 400 });
  return NextResponse.json(await loadReview(day));
}
