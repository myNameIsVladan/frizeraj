import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { isDemo } from "@/lib/config";
import { integrations } from "@/lib/notify";
import { store } from "@/lib/store";
import { addDays, hm, todayIn, toMin } from "@/lib/time";
import { firstError, overrideSchema, scheduleSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

export async function GET() {
  if (!(await isAdmin())) return deny();
  const s = store();
  const settings = await s.getSettings();
  const today = todayIn(settings.timezone);
  const [weekly, overrides] = await Promise.all([s.getWeekly(), s.getOverrides(today, addDays(today, 365))]);
  return NextResponse.json({
    settings,
    weekly: weekly.map((w) => ({
      ...w,
      start_time: hm(w.start_time),
      end_time: hm(w.end_time),
      break_start: hm(w.break_start),
      break_end: hm(w.break_end),
    })),
    overrides: overrides.map((o) => ({ ...o, start_time: hm(o.start_time), end_time: hm(o.end_time) })),
    integrations: integrations(),
    demo: isDemo,
  });
}

/** Sedmični raspored i podešavanja. */
export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = scheduleSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  for (const w of p.data.weekly) {
    if (w.is_open && toMin(w.end_time) <= toMin(w.start_time)) {
      return NextResponse.json({ error: "Kraj radnog vremena mora biti poslije početka." }, { status: 400 });
    }
    if ((w.break_start && !w.break_end) || (!w.break_start && w.break_end)) {
      return NextResponse.json({ error: "Pauza mora imati i početak i kraj." }, { status: 400 });
    }
  }
  await store().saveSettings(p.data.settings);
  await store().saveWeekly(p.data.weekly);
  return NextResponse.json({ ok: true });
}

/** Izuzetak za jedan dan: neradni dan ili drugačije radno vrijeme (i dodatni termini). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = overrideSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const o = p.data;
  if (!o.is_closed && (!o.start_time || !o.end_time || toMin(o.end_time) <= toMin(o.start_time))) {
    return NextResponse.json({ error: "Upiši ispravno radno vrijeme za taj dan." }, { status: 400 });
  }
  await store().saveOverride(o.is_closed ? { ...o, start_time: null, end_time: null } : o);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const day = req.nextUrl.searchParams.get("day") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: "Neispravan datum." }, { status: 400 });
  await store().deleteOverride(day);
  return NextResponse.json({ ok: true });
}
