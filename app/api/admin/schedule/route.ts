import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { isDemo } from "@/lib/config";
import { normalizeWindows } from "@/lib/slots";
import { integrations } from "@/lib/notify";
import { store } from "@/lib/store";
import { addDays, todayIn } from "@/lib/time";
import { firstError, overrideSchema, scheduleSchema } from "@/lib/validate";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Prijavi se." }, { status: 401 });

async function barberOrFirst(id: string | null) {
  const all = await store().getBarbers(true);
  return all.find((b) => b.id === id) ?? all.find((b) => b.active) ?? all[0] ?? null;
}

/** Sve što admin treba za jednog frizera: redovno radno vrijeme, izuzeci, njegove usluge i cijene. */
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
    weekly,
    overrides,
    integrations: integrations(),
    demo: isDemo,
  });
}

/** Redovno (sedmično) radno vrijeme jednog frizera: za svaki dan jedan ili više perioda. */
export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = scheduleSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const weekly = p.data.weekly.map((w) => ({ weekday: w.weekday, is_open: w.is_open, windows: normalizeWindows(w.windows) }));
  if (weekly.some((w) => w.is_open && w.windows.length === 0)) {
    return NextResponse.json({ error: "Otvoren dan mora imati bar jedan period. Dodaj period ili isključi dan." }, { status: 400 });
  }
  await store().saveWeekly(p.data.barberId, weekly);
  return NextResponse.json({ ok: true });
}

/** Izuzetak za jedan dan (stariji način; grupno otvaranje je u /api/admin/open-days). */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return deny();
  const p = overrideSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const { barberId, ...o } = p.data;
  const windows = o.is_closed ? [] : normalizeWindows(o.windows);
  if (!o.is_closed && windows.length === 0) {
    return NextResponse.json({ error: "Dodaj bar jedan period rada za taj dan." }, { status: 400 });
  }
  await store().saveOverride(barberId, { ...o, windows });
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
