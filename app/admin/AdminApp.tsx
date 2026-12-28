"use client";

import { useCallback, useEffect, useState } from "react";
import { MESSAGES } from "@/lib/contact";
import { addDaysLocal, dayLabel, todayLocal, whenLabel } from "@/lib/format";
import AdminBarbers from "./AdminBarbers";
import AdminCustomers from "./AdminCustomers";
import AdminReview from "./AdminReview";
import AdminSettings from "./AdminSettings";
import { CancelSheet, CloseDaySheet, ContactSheet, ExtendSheet, MoveSheet, ShiftPreview, type Changes, type ExtendResponse } from "./AdminSheets";
import TimeInput from "./TimeInput";
import WindowsEditor from "./WindowsEditor";
import {
  api,
  euro,
  windowsLabel,
  type AdminBarber,
  type AdminBooking,
  type AdminService,
  type ContactEntry,
  type DayData,
  type Window,
} from "./adminApi";

type Tab = "dan" | "pregled" | "novi" | "musterije" | "frizeri" | "opste";

type Sheet =
  | { kind: "book"; time?: string }
  | { kind: "hours" }
  | { kind: "cancel"; b: AdminBooking }
  | { kind: "move"; b: AdminBooking }
  | { kind: "extend"; b: AdminBooking }
  | { kind: "close"; bookings: number }
  | { kind: "contact"; title: string; people: ContactEntry[]; template: string; hint?: string };

export default function AdminApp({ siteName }: { siteName: string }) {
  const [tab, setTab] = useState<Tab>("dan");
  const [day, setDay] = useState(todayLocal());
  const [barbers, setBarbers] = useState<AdminBarber[]>([]);
  const [services, setServices] = useState<AdminService[]>([]);
  const [barberId, setBarberId] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [rev, setRev] = useState(0);

  const say = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 3600);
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

  const openContact = (title: string, people: ContactEntry[], template: string, hint?: string) =>
    setSheet({ kind: "contact", title, people, template, hint });

  const activeBarbers = barbers.filter((b) => b.active);
  const close = () => setSheet(null);
  /** Poslije pomjeranja: spisak kome Peja može da javi (mejl se ne šalje sam). */
  const tellMoved = (moved: Changes) => {
    if (!moved.length) return close();
    openContact(
      "Javi im novo vrijeme",
      moved.map((c) => ({ name: c.name, phone: c.phone, email: c.email, when: whenLabel(c.from), to: whenLabel(c.to) })),
      MESSAGES.move(siteName, "{novo}"),
      "Mejl se ne šalje sam. Javi kome želiš, pa dodirni Gotovo.",
    );
  };

  return (
    <div className="adm">
      <header className="adm-top">
        <span className="adm-brand">
          <img className="brand-logo" src="/logo/rijec-kafena.png" alt={siteName} width={156} height={38} />
          <span className="brand-by">admin</span>
        </span>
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
            onCancel={(b) => setSheet({ kind: "cancel", b })}
            onMove={(b) => setSheet({ kind: "move", b })}
            onExtend={(b) => setSheet({ kind: "extend", b })}
            onClose={(n) => setSheet({ kind: "close", bookings: n })}
            onContact={(b) =>
              openContact(
                `Javi: ${b.name}`,
                [{ name: b.name, phone: b.phone, email: b.email ?? null, when: whenLabel(b.starts_at) }],
                MESSAGES.general(siteName),
              )
            }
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
              onDone={(d, moved) => {
                setDay(d);
                setTab("dan");
                refresh();
                if (moved.length) tellMoved(moved);
              }}
            />
          </div>
        )}
        {tab === "pregled" && <AdminReview say={say} />}
        {tab === "musterije" && <AdminCustomers say={say} />}
        {tab === "frizeri" && barberId && (
          <AdminBarbers
            barberId={barberId}
            setBarberId={setBarberId}
            say={say}
            onMetaChange={() => {
              loadMeta();
              refresh();
            }}
            onContact={(title, people) => openContact(title, people, MESSAGES.cancel(siteName, null))}
          />
        )}
        {tab === "opste" && <AdminSettings say={say} onMetaChange={loadMeta} />}
      </main>

      <nav className="tabs" aria-label="Meni">
        {(
          [
            ["dan", "◷", "Termini"],
            ["pregled", "▤", "Pregled"],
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
        <div className="sheet-bg" onClick={close}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sheet-grip" />
            {sheet.kind === "book" && (
              <>
                <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Zakaži termin</h3>
                <p className="muted" style={{ marginTop: 0 }}>{dayLabel(day)}</p>
                <BookingForm
                  initialDay={day}
                  initialTime={sheet.time}
                  barberId={barberId}
                  services={services.filter((s) => s.active)}
                  say={say}
                  onDone={(_, moved) => {
                    refresh();
                    tellMoved(moved);
                  }}
                />
              </>
            )}
            {sheet.kind === "hours" && (
              <HoursForm
                day={day}
                barberId={barberId}
                say={say}
                onDone={() => {
                  close();
                  refresh();
                }}
              />
            )}
            {sheet.kind === "cancel" && (
              <CancelSheet
                booking={sheet.b}
                say={say}
                onClose={close}
                onDone={(reason) => {
                  const b = sheet.b;
                  refresh();
                  say("Termin otkazan i oslobođen.");
                  openContact(
                    `Javi: ${b.name}`,
                    [{ name: b.name, phone: b.phone, email: b.email ?? null, when: whenLabel(b.starts_at) }],
                    MESSAGES.cancel(siteName, reason || null),
                    "Termin je otkazan. Javi mu da zna prije nego što dođe.",
                  );
                }}
              />
            )}
            {sheet.kind === "move" && (
              <MoveSheet
                booking={sheet.b}
                barberId={barberId}
                day={day}
                say={say}
                onClose={close}
                onDone={(to) => {
                  const b = sheet.b;
                  refresh();
                  say("Termin pomjeren.");
                  openContact(
                    `Javi: ${b.name}`,
                    [{ name: b.name, phone: b.phone, email: b.email ?? null, when: whenLabel(b.starts_at) }],
                    MESSAGES.move(siteName, whenLabel(to)),
                    "Termin je pomjeren. Javi mu novo vrijeme; u profilu on vidi da je pomjeren.",
                  );
                }}
              />
            )}
            {sheet.kind === "extend" && (
              <ExtendSheet
                booking={sheet.b}
                say={say}
                onClose={close}
                onDone={(r) => {
                  refresh();
                  say("Sačuvano.");
                  tellMoved(r.changes ?? []);
                }}
              />
            )}
            {sheet.kind === "close" && (
              <CloseDaySheet
                day={day}
                barberId={barberId}
                bookings={sheet.bookings}
                say={say}
                onClose={close}
                onDone={(cancelled) => {
                  refresh();
                  if (cancelled.length) openContact("Javi mušterijama koje si otkazao", cancelled, MESSAGES.cancel(siteName, null));
                  else close();
                }}
              />
            )}
            {sheet.kind === "contact" && (
              <ContactSheet title={sheet.title} people={sheet.people} template={sheet.template} hint={sheet.hint} onClose={close} />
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
  onCancel: (b: AdminBooking) => void;
  onMove: (b: AdminBooking) => void;
  onExtend: (b: AdminBooking) => void;
  onClose: (bookings: number) => void;
  onContact: (b: AdminBooking) => void;
  refresh: () => void;
}) {
  const { day, setDay, barberId, rev, say, onBook, onHours, onCancel, onMove, onExtend, onClose, onContact, refresh } = props;
  const [data, setData] = useState<DayData | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    api<DayData>(`/api/admin/day?day=${day}&barber=${barberId}`).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [day, barberId, rev]);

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
  const open = Boolean(data?.windows.length);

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
            {data && ` · ${open ? windowsLabel(data.windows) : "ne radi"}`}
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
        {data && items.length === 0 && <div className="empty">{open ? "Nema termina za ovaj dan." : "Neradni dan."}</div>}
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
                  {!noShow && Date.parse(b.ends_at) <= Date.now() && <span className="chip chip-ok">završeno</span>}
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
                    <>
                      <button className="linkbtn" onClick={() => onMove(b)}>
                        Pomjeri
                      </button>
                      <button className="linkbtn" onClick={() => onCancel(b)}>
                        Otkaži
                      </button>
                    </>
                  )
                )}
                {!noShow && !isPastDay && Date.parse(b.ends_at) > Date.now() && (
                  <button className="linkbtn" onClick={() => onExtend(b)}>
                    Produži
                  </button>
                )}
                <button className="linkbtn" onClick={() => onContact(b)}>
                  Javi
                </button>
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
              {open ? "Promijeni periode rada za ovaj dan" : "Otvori ovaj dan"}
            </button>
            {open && (
              <button className="btn btn-ghost btn-sm" style={{ width: "100%" }} onClick={() => onClose(bookedCount)}>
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
  onDone: (day: string, moved: Changes) => void;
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
  const [shift, setShift] = useState<{ changes: Changes; hours: ExtendResponse["hours"]; force: boolean } | null>(null);

  // promjena dana, vremena ili trajanja poništava pregled pomjeranja
  useEffect(() => {
    setShift(null);
    setConflict(null);
  }, [day, time, minutes]);

  async function submit(force = false, confirmShift = false) {
    setErr(null);
    if (!time) return setErr("Upiši vrijeme.");
    if (name.trim().length < 2) return setErr("Upiši ime.");
    setBusy(true);
    const r = await api<{ error?: string; code?: string; conflicts?: { name: string; time: string }[]; changes?: Changes; hours?: ExtendResponse["hours"] }>("/api/admin/bookings", {
      method: "POST",
      body: JSON.stringify({ day, time, minutes, barberId: props.barberId, serviceId: serviceId || null, name, phone, note, force, confirmShift }),
    });
    setBusy(false);
    if (r.ok) {
      props.say("Termin upisan.");
      props.onDone(day, r.data.changes ?? []);
      return;
    }
    if (r.data.code === "shift") {
      setConflict(null);
      setShift({ changes: r.data.changes ?? [], hours: r.data.hours, force });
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
          <TimeInput value={time} onChange={setTime} label="Vrijeme" small={false} />
        </label>
      </div>
      <div className="row">
        <label className="field">
          <span className="label">Trajanje</span>
          <select className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {[15, 20, 30, 40, 45, 60, 90, 120].map((m) => (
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
      {shift ? (
        <>
          <ShiftPreview changes={shift.changes} hours={shift.hours} />
          <button type="button" className="btn" onClick={() => submit(shift.force, true)} disabled={busy}>
            {busy ? "Upisujem…" : "Potvrdi i upiši"}
          </button>
          <button type="button" className="linkbtn" style={{ width: "100%", marginTop: 6 }} onClick={() => setShift(null)}>
            Nazad
          </button>
        </>
      ) : conflict ? (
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

/* ---------------- periodi rada za jedan dan ---------------- */

function HoursForm({ day, barberId, say, onDone }: { day: string; barberId: string; say: (t: string) => void; onDone: () => void }) {
  const [windows, setWindows] = useState<Window[]>([
    { start: "10:00", end: "13:00" },
    { start: "16:00", end: "19:30" },
  ]);
  const [err, setErr] = useState<string | null>(null);

  // ako je dan već otvoren, kreni od njegovih perioda
  useEffect(() => {
    api<DayData>(`/api/admin/day?day=${day}&barber=${barberId}`).then((r) => {
      if (r.ok && r.data.windows.length) setWindows(r.data.windows);
    });
  }, [day, barberId]);

  async function save() {
    const r = await api<{ error?: string }>("/api/admin/open-days", {
      method: "POST",
      body: JSON.stringify({ barberId, days: [day], mode: "open", windows }),
    });
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Periode rada za taj dan sam sačuvao.");
    onDone();
  }

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Periodi rada za taj dan</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {dayLabel(day)}. Možeš imati više perioda (npr. 09–11 i 15–17). Važi samo za ovaj datum; termini se prave automatski.
      </p>
      <WindowsEditor value={windows} onChange={setWindows} />
      {err && <div className="err">{err}</div>}
      <button className="btn" style={{ marginTop: 10 }} onClick={save} disabled={!windows.length}>
        Sačuvaj
      </button>
    </>
  );
}
