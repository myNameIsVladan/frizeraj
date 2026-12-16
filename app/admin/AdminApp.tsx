"use client";

import { useCallback, useEffect, useState } from "react";
import { WD_FULL, addDaysLocal, dayLabel, todayLocal } from "@/lib/format";

/* ---------------- tipovi ---------------- */

type DayHours = { start: string; end: string; breakStart: string | null; breakEnd: string | null } | null;
type Override = { day: string; is_closed: boolean; start_time: string | null; end_time: string | null; note: string | null };
type AdminBooking = {
  id: string;
  name: string;
  phone: string | null;
  email?: string | null;
  note: string | null;
  source: "web" | "admin";
  time: string;
  endTime: string;
  minutes: number;
};
type DayData = {
  day: string;
  hours: DayHours;
  override: Override | null;
  slotMinutes: number;
  slots: { time: string; status: "free" | "taken" | "past"; bookingId: string | null }[];
  bookings: AdminBooking[];
};
type Weekly = {
  weekday: number;
  is_open: boolean;
  start_time: string;
  end_time: string;
  break_start: string | null;
  break_end: string | null;
};
type Schedule = {
  settings: { slot_minutes: number; horizon_days: number; min_notice_minutes: number };
  weekly: Weekly[];
  overrides: Override[];
  integrations: { email: boolean; telegram: boolean; gcal: boolean };
  demo: boolean;
};

async function api<T = unknown>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (r.status === 401) location.reload();
  const data = (await r.json().catch(() => ({}))) as T;
  return { ok: r.ok, status: r.status, data };
}

/* ---------------- aplikacija ---------------- */

type Tab = "dan" | "novi" | "raspored";

export default function AdminApp({ siteName }: { siteName: string }) {
  const [tab, setTab] = useState<Tab>("dan");
  const [day, setDay] = useState(todayLocal());
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | { kind: "book"; time?: string } | { kind: "hours" }>(null);
  const [rev, setRev] = useState(0);

  const say = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 2600);
  }, []);
  const refresh = () => setRev((x) => x + 1);

  async function logout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    location.reload();
  }

  return (
    <div className="adm">
      <header className="adm-top">
        <span className="brand-name">{siteName}</span>
        <button onClick={logout}>Odjava</button>
      </header>

      <main className="adm-main">
        {tab === "dan" && (
          <DayTab
            day={day}
            setDay={setDay}
            rev={rev}
            say={say}
            onBook={(time) => setSheet({ kind: "book", time })}
            onHours={() => setSheet({ kind: "hours" })}
            refresh={refresh}
          />
        )}
        {tab === "novi" && (
          <div className="card">
            <h3>Novi termin</h3>
            <p className="muted" style={{ marginTop: -4 }}>
              Za mušterije koje su se javile porukom ili pozivom, ili za naknadni upis. Vrijeme može biti i van rasporeda.
            </p>
            <BookingForm
              initialDay={day}
              say={say}
              onDone={(d) => {
                setDay(d);
                setTab("dan");
                refresh();
              }}
            />
          </div>
        )}
        {tab === "raspored" && <ScheduleTab say={say} />}
      </main>

      <nav className="tabs" aria-label="Meni">
        {(
          [
            ["dan", "◷", "Termini"],
            ["novi", "＋", "Zakaži"],
            ["raspored", "⚙", "Raspored"],
          ] as const
        ).map(([k, ico, label]) => (
          <button key={k} className="tab" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
            <span className="tab-ico" aria-hidden>
              {ico}
            </span>
            {label}
          </button>
        ))}
      </nav>

      {sheet && (
        <div className="sheet-bg" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sheet-grip" />
            {sheet.kind === "book" ? (
              <>
                <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Zakaži termin</h3>
                <p className="muted" style={{ marginTop: 0 }}>{dayLabel(day)}</p>
                <BookingForm
                  initialDay={day}
                  initialTime={sheet.time}
                  say={say}
                  onDone={() => {
                    setSheet(null);
                    refresh();
                  }}
                />
              </>
            ) : (
              <HoursForm
                day={day}
                say={say}
                onDone={() => {
                  setSheet(null);
                  refresh();
                }}
              />
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

/* ---------------- dan ---------------- */

function DayTab(props: {
  day: string;
  setDay: (d: string) => void;
  rev: number;
  say: (t: string) => void;
  onBook: (time?: string) => void;
  onHours: () => void;
  refresh: () => void;
}) {
  const { day, setDay, rev, say, onBook, onHours, refresh } = props;
  const [data, setData] = useState<DayData | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    api<DayData>(`/api/admin/day?day=${day}`).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [day, rev]);

  async function cancelBooking(b: AdminBooking) {
    if (!confirm(`Otkazati termin: ${b.name} u ${b.time}?`)) return;
    const r = await api<{ error?: string }>(`/api/admin/bookings?id=${b.id}`, { method: "DELETE" });
    say(r.ok ? "Termin otkazan." : r.data.error || "Greška.");
    refresh();
  }

  async function closeDay() {
    if (data?.bookings.length && !confirm(`Ovaj dan ima ${data.bookings.length} zakazanih termina. Oni ostaju, samo se zatvara za nova zakazivanja. Nastaviti?`)) return;
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "POST",
      body: JSON.stringify({ day, is_closed: true, start_time: null, end_time: null, note: null }),
    });
    say(r.ok ? "Dan je zatvoren za zakazivanje." : r.data.error || "Greška.");
    refresh();
  }

  async function resetDay() {
    await api(`/api/admin/schedule?day=${day}`, { method: "DELETE" });
    say("Vraćeno redovno radno vrijeme.");
    refresh();
  }

  type Item =
    | { kind: "b"; time: string; b: AdminBooking }
    | { kind: "f"; time: string; past: boolean };
  const items: Item[] = [];
  if (data) {
    for (const b of data.bookings) items.push({ kind: "b", time: b.time, b });
    for (const s of data.slots) if (s.status === "free") items.push({ kind: "f", time: s.time, past: false });
    items.sort((a, b) => a.time.localeCompare(b.time) || (a.kind === "b" ? -1 : 1));
  }
  const today = todayLocal();
  const isPastDay = day < today;
  const freeCount = data?.slots.filter((s) => s.status === "free").length ?? 0;

  return (
    <>
      <div className="daynav">
        <button className="navbtn" onClick={() => setDay(addDaysLocal(day, -1))} aria-label="Prethodni dan">
          ‹
        </button>
        <h2>
          {day === today ? "Danas" : day === addDaysLocal(today, 1) ? "Sjutra" : dayLabel(day).split(",")[0]}
          <small>
            {dayLabel(day)}
            {data && (data.hours ? ` · ${data.hours.start}–${data.hours.end}` : " · ne radi")}
          </small>
        </h2>
        <button className="navbtn" onClick={() => setDay(addDaysLocal(day, 1))} aria-label="Sljedeći dan">
          ›
        </button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input input-sm" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Izaberi datum" />
        {day !== today && (
          <button className="btn btn-ghost btn-sm" style={{ flex: "none" }} onClick={() => setDay(today)}>
            Danas
          </button>
        )}
      </div>

      {data && (
        <p className="muted" style={{ margin: "0 0 10px" }}>
          {data.bookings.length} zakazano · {freeCount} slobodno
          {data.override && <span className="chip chip-k" style={{ marginLeft: 8 }}>{data.override.is_closed ? "zatvoren dan" : "posebno vrijeme"}</span>}
        </p>
      )}

      <div className="list">
        {!data && Array.from({ length: 5 }).map((_, i) => <div key={i} className="skel" style={{ height: 58 }} />)}
        {data && items.length === 0 && <div className="empty">{data.hours ? "Nema termina za ovaj dan." : "Neradni dan."}</div>}
        {items.map((it) =>
          it.kind === "b" ? (
            <div key={it.b.id} className="item booked">
              <div className="item-t">
                {it.b.time}
                <small>{it.b.minutes} min</small>
              </div>
              <div className="item-b">
                <div className="item-name">{it.b.name}</div>
                {it.b.phone && (
                  <div className="item-meta">
                    <a href={`tel:${it.b.phone.replace(/\s/g, "")}`}>{it.b.phone}</a>
                  </div>
                )}
                {it.b.email && <div className="item-meta">{it.b.email}</div>}
                {it.b.note && <div className="item-meta">„{it.b.note}“</div>}
                <span className={`chip ${it.b.source === "web" ? "chip-b" : ""}`}>{it.b.source === "web" ? "sajt" : "ručno"}</span>
              </div>
              {!isPastDay && (
                <div className="item-act">
                  <button className="linkbtn" onClick={() => cancelBooking(it.b)}>
                    Otkaži
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div key={`f-${it.time}`} className={`item free ${it.past ? "past" : ""}`}>
              <div className="item-t">{it.time}</div>
              <div className="item-b">{it.past ? "prošlo" : "slobodno"}</div>
              {!it.past && (
                <button className="btn btn-ghost btn-sm" onClick={() => onBook(it.time)}>
                  Zakaži
                </button>
              )}
            </div>
          ),
        )}
      </div>

      {data && !isPastDay && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Ovaj dan</h3>
          <div style={{ display: "grid", gap: 8 }}>
            <button className="btn btn-dark btn-sm" style={{ width: "100%" }} onClick={() => onBook()}>
              + Termin van rasporeda
            </button>
            <button className="btn btn-ghost btn-sm" style={{ width: "100%" }} onClick={onHours}>
              {data.hours ? "Promijeni radno vrijeme za ovaj dan" : "Otvori ovaj dan"}
            </button>
            {data.hours && (
              <button className="btn btn-ghost btn-sm" style={{ width: "100%" }} onClick={closeDay}>
                Zatvori dan (ne radim)
              </button>
            )}
            {data.override && (
              <button className="linkbtn" onClick={resetDay}>
                Vrati redovno radno vrijeme
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- forma za ručno zakazivanje ---------------- */

function BookingForm(props: {
  initialDay: string;
  initialTime?: string;
  say: (t: string) => void;
  onDone: (day: string) => void;
}) {
  const [day, setDay] = useState(props.initialDay);
  const [time, setTime] = useState(props.initialTime || "");
  const [minutes, setMinutes] = useState(30);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  async function submit(force = false) {
    setErr(null);
    if (!time) return setErr("Upiši vrijeme.");
    if (name.trim().length < 2) return setErr("Upiši ime.");
    setBusy(true);
    const r = await api<{ error?: string; code?: string; conflicts?: { name: string; time: string }[] }>("/api/admin/bookings", {
      method: "POST",
      body: JSON.stringify({ day, time, minutes, name, phone, note, force }),
    });
    setBusy(false);
    if (r.ok) {
      props.say("Termin upisan.");
      props.onDone(day);
      return;
    }
    if (r.data.code === "overlap") {
      setConflict(r.data.conflicts?.map((c) => `${c.time} ${c.name}`).join(", ") || "postojeći termin");
      return;
    }
    setErr(r.data.error || "Greška.");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <div className="row">
        <label className="field">
          <span className="label">Dan</span>
          <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </label>
        <label className="field">
          <span className="label">Vrijeme</span>
          <input className="input" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      <label className="field">
        <span className="label">Trajanje</span>
        <select className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[15, 20, 30, 45, 60, 90, 120].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="label">Ime</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="words" maxLength={80} />
      </label>
      <label className="field">
        <span className="label">
          Telefon <span className="muted">(nije obavezno)</span>
        </span>
        <input className="input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
      </label>
      <label className="field">
        <span className="label">
          Napomena <span className="muted">(npr. „pisao na Instagramu“)</span>
        </span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </label>
      {err && <div className="err">{err}</div>}
      {conflict ? (
        <div className="err">
          Preklapa se sa: {conflict}.
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => submit(true)} disabled={busy}>
              Svejedno upiši
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConflict(null)}>
              Promijeni
            </button>
          </div>
        </div>
      ) : (
        <button className="btn" disabled={busy}>
          {busy ? "Upisujem…" : "Upiši termin"}
        </button>
      )}
    </form>
  );
}

/* ---------------- posebno radno vrijeme za dan ---------------- */

function HoursForm({ day, say, onDone }: { day: string; say: (t: string) => void; onDone: () => void }) {
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "POST",
      body: JSON.stringify({ day, is_closed: false, start_time: start, end_time: end, note: null }),
    });
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Radno vrijeme za taj dan sačuvano.");
    onDone();
  }

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Radno vrijeme za taj dan</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {dayLabel(day)}. Važi samo za ovaj datum; termini se prave automatski. Ovako se dodaju i dodatni termini (npr. radiš duže).
      </p>
      <div className="row">
        <label className="field">
          <span className="label">Od</span>
          <input className="input" type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Do</span>
          <input className="input" type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn" onClick={save}>
        Sačuvaj
      </button>
    </>
  );
}

/* ---------------- raspored ---------------- */

const ORDER = [1, 2, 3, 4, 5, 6, 0];

function ScheduleTab({ say }: { say: (t: string) => void }) {
  const [s, setS] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ov, setOv] = useState<Override>({ day: addDaysLocal(todayLocal(), 1), is_closed: true, start_time: "09:00", end_time: "15:00", note: "" });

  const load = useCallback(() => {
    api<Schedule>("/api/admin/schedule").then((r) => r.ok && setS(r.data));
  }, []);
  useEffect(load, [load]);

  if (!s) return <div className="skel" style={{ height: 300 }} />;

  const setW = (wd: number, patch: Partial<Weekly>) =>
    setS({ ...s, weekly: s.weekly.map((w) => (w.weekday === wd ? { ...w, ...patch } : w)) });

  async function save() {
    if (!s) return;
    setBusy(true);
    setErr(null);
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "PUT",
      body: JSON.stringify({ settings: s.settings, weekly: s.weekly }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Raspored sačuvan.");
  }

  async function addOverride() {
    const r = await api<{ error?: string }>("/api/admin/schedule", { method: "POST", body: JSON.stringify(ov) });
    if (!r.ok) return say(r.data.error || "Greška.");
    say("Sačuvano.");
    load();
  }

  async function removeOverride(day: string) {
    await api(`/api/admin/schedule?day=${day}`, { method: "DELETE" });
    say("Obrisano.");
    load();
  }

  return (
    <>
      {s.demo && (
        <div className="err" style={{ background: "#fff3d6", borderColor: "#e8cf8f", color: "#5b4410" }}>
          Demo režim: podaci se čuvaju samo dok server radi. Poveži Supabase da bi se trajno čuvali.
        </div>
      )}

      <div className="card">
        <h3>Radno vrijeme po danima</h3>
        {ORDER.map((wd) => {
          const w = s.weekly.find((x) => x.weekday === wd)!;
          const hasBreak = Boolean(w.break_start || w.break_end);
          return (
            <div key={wd} className="week-row">
              <label className="switch">
                <input type="checkbox" checked={w.is_open} onChange={(e) => setW(wd, { is_open: e.target.checked })} />
                <b style={{ textTransform: "capitalize" }}>{WD_FULL[wd]}</b>
              </label>
              {w.is_open ? (
                <div style={{ display: "grid", gap: 6 }}>
                  <div className="week-times">
                    <input className="input input-sm" type="time" step={300} value={w.start_time} onChange={(e) => setW(wd, { start_time: e.target.value })} aria-label="Od" />
                    <span>–</span>
                    <input className="input input-sm" type="time" step={300} value={w.end_time} onChange={(e) => setW(wd, { end_time: e.target.value })} aria-label="Do" />
                  </div>
                  {hasBreak ? (
                    <div className="week-times">
                      <input className="input input-sm" type="time" step={300} value={w.break_start || ""} onChange={(e) => setW(wd, { break_start: e.target.value || null })} aria-label="Pauza od" />
                      <span className="muted">pauza</span>
                      <input className="input input-sm" type="time" step={300} value={w.break_end || ""} onChange={(e) => setW(wd, { break_end: e.target.value || null })} aria-label="Pauza do" />
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="linkbtn"
                    style={{ justifySelf: "start" }}
                    onClick={() => setW(wd, hasBreak ? { break_start: null, break_end: null } : { break_start: "13:00", break_end: "14:00" })}
                  >
                    {hasBreak ? "Ukloni pauzu" : "+ Dodaj pauzu"}
                  </button>
                </div>
              ) : (
                <span className="muted">ne radi</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Termini</h3>
        <label className="field">
          <span className="label">Trajanje jednog termina</span>
          <select className="input" value={s.settings.slot_minutes} onChange={(e) => setS({ ...s, settings: { ...s.settings, slot_minutes: Number(e.target.value) } })}>
            {[15, 20, 30, 40, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Najkasnije zakazivanje prije termina</span>
          <select className="input" value={s.settings.min_notice_minutes} onChange={(e) => setS({ ...s, settings: { ...s.settings, min_notice_minutes: Number(e.target.value) } })}>
            {[0, 30, 60, 120, 180, 720, 1440].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "bez ograničenja" : m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : "dan ranije"}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Koliko dana unaprijed može da se zakaže</span>
          <select className="input" value={s.settings.horizon_days} onChange={(e) => setS({ ...s, settings: { ...s.settings, horizon_days: Number(e.target.value) } })}>
            {[7, 14, 21, 30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} dana
              </option>
            ))}
          </select>
        </label>
        {err && <div className="err">{err}</div>}
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "Čuvam…" : "Sačuvaj raspored"}
        </button>
      </div>

      <div className="card">
        <h3>Neradni dani i izuzeci</h3>
        <p className="muted" style={{ marginTop: -4 }}>Praznici, odmor ili dan kad radiš drugačije.</p>
        <div className="row">
          <label className="field">
            <span className="label">Datum</span>
            <input className="input input-sm" type="date" value={ov.day} onChange={(e) => setOv({ ...ov, day: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Šta</span>
            <select className="input input-sm" value={ov.is_closed ? "z" : "o"} onChange={(e) => setOv({ ...ov, is_closed: e.target.value === "z" })}>
              <option value="z">Ne radim</option>
              <option value="o">Drugo vrijeme</option>
            </select>
          </label>
        </div>
        {!ov.is_closed && (
          <div className="row">
            <label className="field">
              <span className="label">Od</span>
              <input className="input input-sm" type="time" step={300} value={ov.start_time || ""} onChange={(e) => setOv({ ...ov, start_time: e.target.value })} />
            </label>
            <label className="field">
              <span className="label">Do</span>
              <input className="input input-sm" type="time" step={300} value={ov.end_time || ""} onChange={(e) => setOv({ ...ov, end_time: e.target.value })} />
            </label>
          </div>
        )}
        <label className="field">
          <span className="label">
            Napomena <span className="muted">(za tebe)</span>
          </span>
          <input className="input input-sm" value={ov.note || ""} onChange={(e) => setOv({ ...ov, note: e.target.value })} placeholder="npr. Nova godina" />
        </label>
        <button className="btn btn-dark btn-sm" style={{ width: "100%" }} onClick={addOverride}>
          Dodaj
        </button>

        {s.overrides.length > 0 && (
          <div className="list" style={{ marginTop: 14 }}>
            {s.overrides.map((o) => (
              <div key={o.day} className="item">
                <div className="item-b">
                  <div className="item-name">{dayLabel(o.day)}</div>
                  <div className="item-meta">
                    {o.is_closed ? "ne radi" : `${o.start_time}–${o.end_time}`}
                    {o.note ? ` · ${o.note}` : ""}
                  </div>
                </div>
                <button className="linkbtn" onClick={() => removeOverride(o.day)}>
                  Obriši
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Obavještenja</h3>
        <div className="status-dots">
          <span className={`chip ${s.integrations.email ? "chip-k" : ""}`}>Mejl {s.integrations.email ? "✓" : "nije podešen"}</span>
          <span className={`chip ${s.integrations.telegram ? "chip-k" : ""}`}>Telegram {s.integrations.telegram ? "✓" : "nije podešen"}</span>
          <span className={`chip ${s.integrations.gcal ? "chip-k" : ""}`}>Google kalendar {s.integrations.gcal ? "✓" : "nije podešen"}</span>
        </div>
      </div>
    </>
  );
}
