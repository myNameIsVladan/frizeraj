import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { isDemo } from "@/lib/config";
import { integrations } from "@/lib/notify";
import { store } from "@/lib/store";
import { addDays, hm, todayIn, toMin } from "@/lib/time";
import { firstError, overrideSchema, scheduleSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

async function barberOrFirst(id: string | null) {
  const all = await store().getBarbers(true);
  return all.find((b) => b.id === id) ?? all.find((b) => b.active) ?? all[0] ?? null;
}

/** Sve što admin treba za jednog frizera: radno vrijeme, izuzeci, njegove usluge i cijene. */
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const s = store();
  const [settings, barbers, services] = await Promise.all([s.getSettings(), s.getBarbers(true), s.getServices(true)]);
  const barber = await barberOrFirst(req.nextUrl.searchParams.get("barber"));
  if (!barber) return NextResponse.json({ error: "Nema frizera." }, { status: 404 });
  const today = todayIn(settings.timezone);
  const [weekly, overrides, barberServices] = await Promise.all([
    s.getWeekly(barber.id),
    s.getOverrides(barber.id, today, addDays(today, 365)),
    s.getBarberServices(barber.id),
  ]);
  return NextResponse.json({
    settings,
    barbers,
    services,
    barberServices,
    barberId: barber.id,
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

/** Sedmično radno vrijeme jednog frizera. */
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
  await store().saveWeekly(p.data.barberId, p.data.weekly.map((w) => ({ ...w })));
  return NextResponse.json({ ok: true });
}

/** Izuzetak za jedan dan: neradni dan ili drugačije radno vrijeme (i dodatni termini). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = overrideSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { barberId, ...o } = p.data;
  if (!o.is_closed && (!o.start_time || !o.end_time || toMin(o.end_time) <= toMin(o.start_time))) {
    return NextResponse.json({ error: "Upiši ispravno radno vrijeme za taj dan." }, { status: 400 });
  }
  await store().saveOverride(barberId, o.is_closed ? { ...o, start_time: null, end_time: null } : o);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const day = req.nextUrl.searchParams.get("day") ?? "";
  const barber = await barberOrFirst(req.nextUrl.searchParams.get("barber"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !barber) {
    return NextResponse.json({ error: "Neispravan zahtjev." }, { status: 400 });
  }
  await store().deleteOverride(barber.id, day);
  return NextResponse.json({ ok: true });
}
