"use client";

import { useCallback, useEffect, useState } from "react";
import { addDaysLocal, dayLabel, todayLocal } from "@/lib/format";
import AdminCustomers from "./AdminCustomers";
import AdminBarbers from "./AdminBarbers";
import AdminSettings from "./AdminSettings";
import { api, euro, type AdminBarber, type AdminService } from "./adminApi";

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
  status: "confirmed" | "no_show";
  service_name: string | null;
  service_price: number | null;
  customer_id: string | null;
  time: string;
  endTime: string;
  minutes: number;
  started: boolean;
};
type Flag = { cancels: number; noShows: number; blocked: boolean };
type DayData = {
  day: string;
  hours: DayHours;
  override: Override | null;
  slotMinutes: number;
  slots: { time: string; status: "free" | "taken" | "past"; bookingId: string | null }[];
  bookings: AdminBooking[];
  flags: Record<string, Flag>;
};

type Tab = "dan" | "novi" | "musterije" | "frizeri" | "opste";

export default function AdminApp({ siteName }: { siteName: string }) {
  const [tab, setTab] = useState<Tab>("dan");
  const [day, setDay] = useState(todayLocal());
  const [barbers, setBarbers] = useState<AdminBarber[]>([]);
  const [services, setServices] = useState<AdminService[]>([]);
  const [barberId, setBarberId] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | { kind: "book"; time?: string } | { kind: "hours" }>(null);
  const [rev, setRev] = useState(0);

  const say = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 3200);
  }, []);
  const refresh = () => setRev((x) => x + 1);

  const loadMeta = useCallback(async () => {
    const r = await api<{ barbers: AdminBarber[]; services: AdminService[]; barberId: string }>("/api/admin/schedule");
    if (!r.ok) return;
    setBarbers(r.data.barbers);
    setServices(r.data.services);
    setBarberId((cur) => (r.data.barbers.some((b) => b.id === cur) ? cur : r.data.barberId));
  }, []);
  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  async function logout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    location.reload();
  }

  const activeBarbers = barbers.filter((b) => b.active);

  return (
    <div className="adm">
      <header className="adm-top">
        <span className="brand-name">{siteName}</span>
        <button onClick={logout}>Odjava</button>
      </header>

      <main className="adm-main">
        {activeBarbers.length > 1 && (tab === "dan" || tab === "novi") && (
          <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Frizer">
            {activeBarbers.map((b) => (
              <button key={b.id} className="chip-btn" aria-pressed={b.id === barberId} onClick={() => setBarberId(b.id)}>
                {b.name}
              </button>
            ))}
          </div>
        )}

        {tab === "dan" && barberId && (
          <DayTab
            day={day}
            setDay={setDay}
            barberId={barberId}
            rev={rev}
            say={say}
            onBook={(time) => setSheet({ kind: "book", time })}
            onHours={() => setSheet({ kind: "hours" })}
            refresh={refresh}
          />
        )}
        {tab === "novi" && barberId && (
          <div className="card">
            <h3>Novi termin</h3>
            <p className="muted" style={{ marginTop: -4 }}>
              Za mušterije koje su se javile porukom ili pozivom, ili za naknadni upis. Vrijeme može biti i van rasporeda.
            </p>
            <BookingForm
              initialDay={day}
              barberId={barberId}
              services={services.filter((s) => s.active)}
              say={say}
              onDone={(d) => {
                setDay(d);
                setTab("dan");
                refresh();
              }}
            />
          </div>
        )}
        {tab === "musterije" && <AdminCustomers say={say} />}
        {tab === "frizeri" && barberId && (
          <AdminBarbers barberId={barberId} setBarberId={setBarberId} say={say} onMetaChange={loadMeta} />
        )}
        {tab === "opste" && <AdminSettings say={say} onMetaChange={loadMeta} />}
      </main>

      <nav className="tabs" aria-label="Meni">
        {(
          [
            ["dan", "◷", "Termini"],
            ["novi", "＋", "Zakaži"],
            ["musterije", "☺", "Mušterije"],
            ["frizeri", "✂", "Frizeri"],
            ["opste", "⚙", "Opšte"],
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
                  barberId={barberId}
                  services={services.filter((s) => s.active)}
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
                barberId={barberId}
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
  barberId: string;
  rev: number;
  say: (t: string) => void;
  onBook: (time?: string) => void;
  onHours: () => void;
  refresh: () => void;
}) {
  const { day, setDay, barberId, rev, say, onBook, onHours, refresh } = props;
  const [data, setData] = useState<DayData | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    api<DayData>(`/api/admin/day?day=${day}&barber=${barberId}`).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [day, barberId, rev]);

  async function cancelBooking(b: AdminBooking) {
    if (!confirm(`Otkazati termin: ${b.name} u ${b.time}? Termin se oslobađa.`)) return;
    const r = await api<{ error?: string }>(`/api/admin/bookings?id=${b.id}`, { method: "DELETE" });
    say(r.ok ? "Termin otkazan i oslobođen." : r.data.error || "Greška.");
    refresh();
  }

  async function setNoShow(b: AdminBooking, noShow: boolean) {
    const r = await api<{ error?: string; flagged?: boolean }>("/api/admin/bookings", {
      method: "PATCH",
      body: JSON.stringify({ id: b.id, status: noShow ? "no_show" : "confirmed" }),
    });
    if (!r.ok) say(r.data.error || "Greška.");
    else if (r.data.flagged) say("Označeno. Nije došao više puta zaredom: poslato ti je upozorenje, blokiraš u tabu Mušterije.");
    else say(noShow ? "Označeno: nije došao." : "Oznaka poništena.");
    refresh();
  }

  async function closeDay() {
    if (data?.bookings.length && !confirm(`Ovaj dan ima ${data.bookings.length} termina. Oni ostaju, samo se zatvara za nova zakazivanja. Nastaviti?`)) return;
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "POST",
      body: JSON.stringify({ barberId, day, is_closed: true, start_time: null, end_time: null, note: null }),
    });
    say(r.ok ? "Dan je zatvoren za zakazivanje." : r.data.error || "Greška.");
    refresh();
  }

  async function resetDay() {
    await api(`/api/admin/schedule?day=${day}&barber=${barberId}`, { method: "DELETE" });
    say("Vraćeno redovno radno vrijeme.");
    refresh();
  }

  type Item = { kind: "b"; time: string; b: AdminBooking } | { kind: "f"; time: string };
  const items: Item[] = [];
  if (data) {
    for (const b of data.bookings) items.push({ kind: "b", time: b.time, b });
    for (const s of data.slots) if (s.status === "free") items.push({ kind: "f", time: s.time });
    items.sort((a, b) => a.time.localeCompare(b.time) || (a.kind === "b" ? -1 : 1));
  }
  const today = todayLocal();
  const isPastDay = day < today;
  const freeCount = data?.slots.filter((s) => s.status === "free").length ?? 0;
  const bookedCount = data?.bookings.filter((b) => b.status === "confirmed").length ?? 0;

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
          {bookedCount} zakazano · {freeCount} slobodno
          {data.override && <span className="chip chip-k" style={{ marginLeft: 8 }}>{data.override.is_closed ? "zatvoren dan" : "posebno vrijeme"}</span>}
        </p>
      )}

      <div className="list">
        {!data && Array.from({ length: 5 }).map((_, i) => <div key={i} className="skel" style={{ height: 58 }} />)}
        {data && items.length === 0 && <div className="empty">{data.hours ? "Nema termina za ovaj dan." : "Neradni dan."}</div>}
        {items.map((it) => {
          if (it.kind === "f") {
            return (
              <div key={`f-${it.time}`} className="item free">
                <div className="item-t">{it.time}</div>
                <div className="item-b">slobodno</div>
                <button className="btn btn-ghost btn-sm" onClick={() => onBook(it.time)}>
                  Zakaži
                </button>
              </div>
            );
          }
          const b = it.b;
          const fl = b.customer_id ? data?.flags[b.customer_id] : undefined;
          const noShow = b.status === "no_show";
          return (
            <div key={b.id} className={`item booked ${noShow ? "s-no_show" : ""}`}>
              <div className="item-t">
                {b.time}
                <small>{b.minutes} min</small>
              </div>
              <div className="item-b">
                <div className="item-name">{b.name}</div>
                {b.service_name && (
                  <div className="item-meta">
                    {b.service_name}
                    {b.service_price !== null && ` · ${euro(b.service_price)}`}
                  </div>
                )}
                {b.phone && (
                  <div className="item-meta">
                    <a href={`tel:${b.phone.replace(/\s/g, "")}`}>{b.phone}</a>
                  </div>
                )}
                {b.email && <div className="item-meta">{b.email}</div>}
                {b.note && <div className="item-meta">„{b.note}“</div>}
                <div className="chiprow">
                  <span className={`chip ${b.source === "web" ? "chip-b" : ""}`}>{b.source === "web" ? "sajt" : "ručno"}</span>
                  {noShow && <span className="chip chip-b">nije došao</span>}
                  {fl?.blocked && <span className="chip chip-b">blokiran nalog</span>}
                  {fl && fl.cancels >= 2 && <span className="chip warn">⚠ otkazao {fl.cancels}× zaredom</span>}
                  {fl && fl.noShows >= 1 && <span className="chip warn">⚠ nije došao {fl.noShows}× zaredom</span>}
                </div>
              </div>
              <div className="item-act">
                {noShow ? (
                  <button className="linkbtn" onClick={() => setNoShow(b, false)}>
                    Poništi
                  </button>
                ) : b.started ? (
                  <button className="linkbtn" onClick={() => setNoShow(b, true)}>
                    Nije došao
                  </button>
                ) : (
                  !isPastDay && (
                    <button className="linkbtn" onClick={() => cancelBooking(b)}>
                      Otkaži
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })}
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
  barberId: string;
  services: AdminService[];
  say: (t: string) => void;
  onDone: (day: string) => void;
}) {
  const [day, setDay] = useState(props.initialDay);
  const [time, setTime] = useState(props.initialTime || "");
  const [minutes, setMinutes] = useState(30);
  const [serviceId, setServiceId] = useState("");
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
      body: JSON.stringify({ day, time, minutes, barberId: props.barberId, serviceId: serviceId || null, name, phone, note, force }),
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
      <div className="row">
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
        {props.services.length > 0 && (
          <label className="field">
            <span className="label">Usluga</span>
            <select className="input" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              <option value="">—</option>
              {props.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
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

function HoursForm({ day, barberId, say, onDone }: { day: string; barberId: string; say: (t: string) => void; onDone: () => void }) {
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "POST",
      body: JSON.stringify({ barberId, day, is_closed: false, start_time: start, end_time: end, note: null }),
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
