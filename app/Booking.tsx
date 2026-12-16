"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MON, WD_SHORT, dayLabel, dayParts, dayShort, icsFile } from "@/lib/format";

type Day = { day: string; weekday: number; open: boolean; free: number };
type Slot = { time: string; status: "free" | "taken" };
type Done = { day: string; time: string; startsAt: string; endsAt: string };
type Customer = { id: string; first_name: string; last_name: string; email: string; phone: string };
type Mine = { id: string; day: string; time: string; startsAt: string; endsAt: string; note: string | null };

export default function Booking({ siteName, address, phone }: { siteName: string; address: string; phone: string }) {
  const [customer, setCustomer] = useState<Customer | null | undefined>(undefined); // undefined = učitava se
  const [view, setView] = useState<"book" | "mine">("book");
  const [days, setDays] = useState<Day[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [hp, setHp] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setCustomer(j.customer ?? null))
      .catch(() => setCustomer(null));
  }, []);

  const loadDays = useCallback(async () => {
    const r = await fetch("/api/availability", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    setDays(j.days);
    return j.days as Day[];
  }, []);

  useEffect(() => {
    loadDays()
      .then((list) => {
        const first = list.find((d) => d.open && d.free > 0);
        if (first) setDay(first.day);
      })
      .catch(() => setErr("Kalendar se nije učitao. Osvježi stranicu."));
  }, [loadDays]);

  const loadSlots = useCallback(async (d: string) => {
    setSlots(null);
    const r = await fetch(`/api/slots?day=${d}`, { cache: "no-store" });
    const j = await r.json();
    setSlots(r.ok ? j.slots : []);
  }, []);

  useEffect(() => {
    if (!day) return;
    setTime(null);
    loadSlots(day);
  }, [day, loadSlots]);

  function scrollToForm() {
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function pickTime(t: string) {
    setTime(t);
    setErr(null);
    scrollToForm();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setCustomer(null);
    setView("book");
    setDone(null);
  }

  async function submit() {
    if (!day || !time) return;
    if (!customer) return scrollToForm();
    setErr(null);
    setSending(true);
    try {
      const r = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, time, note, website: hp }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error || "Zakazivanje nije uspjelo.");
        if (r.status === 401) setCustomer(null);
        if (r.status === 409) {
          await loadSlots(day);
          loadDays().catch(() => {});
        }
        return;
      }
      setDone({ day, time, startsAt: j.startsAt, endsAt: j.endsAt });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErr("Nema veze sa internetom. Pokušaj ponovo.");
    } finally {
      setSending(false);
    }
  }

  function addToCalendar() {
    if (!done) return;
    const blob = new Blob(
      [icsFile({ title: `${siteName}: šišanje`, startsAt: done.startsAt, endsAt: done.endsAt, location: address })],
      { type: "text/calendar;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "frizeraj-termin.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function again() {
    setDone(null);
    setTime(null);
    setNote("");
    loadDays().catch(() => {});
    if (day) loadSlots(day);
  }

  const free = slots?.filter((s) => s.status === "free").length ?? 0;
  const fullName = customer ? `${customer.first_name} ${customer.last_name}` : "";

  return (
    <>
      <header className="hero">
        <div className="brand" aria-label={`${siteName} by Peja`}>
          <span className="brand-name">{siteName}</span>
          <span className="brand-by">by Peja</span>
        </div>
        <p className="hero-sub">Berbernica · {address}</p>
        {customer && (
          <nav className="userbar" aria-label="Nalog">
            <span>Zdravo, {customer.first_name}</span>
            <button onClick={() => setView(view === "mine" ? "book" : "mine")}>{view === "mine" ? "Zakaži" : "Moji termini"}</button>
            <button onClick={logout}>Odjava</button>
          </nav>
        )}
      </header>

      <main className="wrap">
        {view === "mine" && customer ? (
          <MyBookings onBook={() => setView("book")} />
        ) : done ? (
          <section className="done" aria-live="polite">
            <div className="done-ico" aria-hidden>
              ✓
            </div>
            <h2>Vidimo se!</h2>
            <p className="muted">Termin je zakazan. Peja je dobio obavještenje.</p>
            <div className="ticket">
              <div className="ticket-row">
                <span>Ime</span>
                <b>{fullName}</b>
              </div>
              <div className="ticket-row">
                <span>Dan</span>
                <b>{dayLabel(done.day)}</b>
              </div>
              <div className="ticket-row">
                <span>Vrijeme</span>
                <b>{done.time}</b>
              </div>
              <div className="ticket-row">
                <span>Gdje</span>
                <b>{address}</b>
              </div>
            </div>
            <div className="stack">
              <button className="btn btn-dark" onClick={addToCalendar}>
                Dodaj u moj kalendar
              </button>
              <button className="btn btn-ghost" onClick={() => setView("mine")}>
                Moji termini
              </button>
              {phone && (
                <a className="linkbtn" href={`tel:${phone.replace(/\s/g, "")}`} style={{ textAlign: "center", textDecoration: "none" }}>
                  Ne možeš doći? Pozovi
                </a>
              )}
              <button className="linkbtn" onClick={again}>
                Zakaži još jedan termin
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="step" aria-labelledby="s1">
              <div className="step-h">
                <span className="step-n">1</span>
                <h2 className="step-t" id="s1">
                  Izaberi dan
                </h2>
              </div>
              <div className="days" role="group" aria-label="Dani">
                {!days &&
                  Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="skel" style={{ width: 64, height: 84, flex: "none" }} />
                  ))}
                {days?.map((d) => {
                  const p = dayParts(d.day);
                  const off = !d.open || d.free === 0;
                  return (
                    <button
                      key={d.day}
                      className="day"
                      aria-pressed={d.day === day}
                      disabled={off}
                      onClick={() => setDay(d.day)}
                      aria-label={`${dayLabel(d.day)}${!d.open ? ", ne radi" : d.free === 0 ? ", popunjeno" : `, ${d.free} slobodnih`}`}
                    >
                      <span className="day-wd">{WD_SHORT[p.wd]}</span>
                      <span className="day-d">{p.d}</span>
                      <span className="day-m">{!d.open ? "ne radi" : d.free === 0 ? "puno" : MON[p.m - 1]}</span>
                      <span className="day-dot" />
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="step" aria-labelledby="s2">
              <div className="step-h">
                <span className="step-n">2</span>
                <h2 className="step-t" id="s2">
                  Izaberi vrijeme
                </h2>
              </div>
              {day && <p className="muted" style={{ margin: "-6px 0 12px" }}>{dayLabel(day)}{slots ? ` · ${free} slobodnih` : ""}</p>}
              {!day && days && <div className="empty">Trenutno nema slobodnih termina. Javi se porukom ili pozivom.</div>}
              {day && !slots && (
                <div className="times">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="skel" />
                  ))}
                </div>
              )}
              {slots && slots.length === 0 && <div className="empty">Za ovaj dan nema više termina.</div>}
              {slots && slots.length > 0 && (
                <div className="times" role="group" aria-label="Termini">
                  {slots.map((s) => (
                    <button
                      key={s.time}
                      className="time"
                      disabled={s.status !== "free"}
                      aria-pressed={s.time === time}
                      onClick={() => pickTime(s.time)}
                      aria-label={`${s.time}${s.status !== "free" ? ", zauzeto" : ""}`}
                    >
                      {s.time}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="step" aria-labelledby="s3" ref={formRef} style={{ scrollMarginTop: 16 }}>
              <div className="step-h">
                <span className="step-n">3</span>
                <h2 className="step-t" id="s3">
                  {customer ? "Potvrdi" : "Prijavi se"}
                </h2>
              </div>

              {customer === undefined && <div className="skel" style={{ height: 120 }} />}
              {customer === null && <AuthBox onAuthed={setCustomer} />}
              {customer && (
                <>
                  <div className="who">
                    <div>
                      <b>{fullName}</b>
                      <div className="muted">{customer.email}</div>
                      <div className="muted">{customer.phone}</div>
                    </div>
                    <button className="linkbtn" onClick={logout}>
                      Nisi ti?
                    </button>
                  </div>
                  <label className="field">
                    <span className="label">
                      Napomena <span className="muted">(nije obavezno)</span>
                    </span>
                    <textarea
                      className="input"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="npr. fade + brada"
                      maxLength={300}
                      rows={2}
                    />
                  </label>
                  <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
                </>
              )}
              {err && (
                <div className="err" role="alert">
                  {err}
                </div>
              )}
            </section>

            <footer className="foot">
              {address}
              {phone && (
                <>
                  {" · "}
                  <a href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>
                </>
              )}
            </footer>
          </>
        )}
      </main>

      {!done && view === "book" && (
        <div className="bar">
          <div className="bar-in">
            <p className="bar-hint">{day && time ? `${dayShort(day)} u ${time}` : "Izaberi dan i vrijeme"}</p>
            <button className="btn" disabled={!day || !time || sending || customer === undefined} onClick={submit}>
              {sending ? "Zakazujem…" : !time ? "Zakaži termin" : customer ? `Zakaži ${time}` : "Prijavi se i zakaži"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- prijava / pravljenje naloga ---------------- */

function AuthBox({ onAuthed }: { onAuthed: (c: Customer) => void }) {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [f, setF] = useState({ first_name: "", last_name: "", email: "", phone: "", password: "" });
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "login" ? { email: f.email, password: f.password } : { ...f, website: hp }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error || "Nije uspjelo.");
        if (j.code === "exists") setMode("login");
        return;
      }
      onAuthed(j.customer);
    } catch {
      setErr("Nema veze sa internetom. Pokušaj ponovo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="muted" style={{ margin: "-6px 0 12px" }}>
        Za zakazivanje treba nalog, da Peja zna ko dolazi i da možeš da vidiš ili otkažeš svoje termine.
      </p>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>
          Novi nalog
        </button>
        <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>
          Već imam nalog
        </button>
      </div>

      {mode === "register" && (
        <div className="row2">
          <label className="field">
            <span className="label">Ime</span>
            <input className="input" value={f.first_name} onChange={set("first_name")} autoComplete="given-name" autoCapitalize="words" maxLength={40} />
          </label>
          <label className="field">
            <span className="label">Prezime</span>
            <input className="input" value={f.last_name} onChange={set("last_name")} autoComplete="family-name" autoCapitalize="words" maxLength={40} />
          </label>
        </div>
      )}
      <label className="field">
        <span className="label">Mejl</span>
        <input className="input" type="email" inputMode="email" value={f.email} onChange={set("email")} autoComplete="email" autoCapitalize="none" autoCorrect="off" maxLength={120} placeholder="ime@mejl.com" />
      </label>
      {mode === "register" && (
        <label className="field">
          <span className="label">Broj telefona</span>
          <input className="input" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" maxLength={30} placeholder="067 123 456" />
        </label>
      )}
      <label className="field">
        <span className="label">
          Lozinka {mode === "register" && <span className="muted">(najmanje 8 znakova)</span>}
        </span>
        <input
          className="input"
          type="password"
          value={f.password}
          onChange={set("password")}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          maxLength={72}
        />
      </label>
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      <button className="btn btn-dark" disabled={busy}>
        {busy ? "Samo trenutak…" : mode === "register" ? "Napravi nalog" : "Prijavi se"}
      </button>
    </form>
  );
}

/* ---------------- moji termini ---------------- */

function MyBookings({ onBook }: { onBook: () => void }) {
  const [list, setList] = useState<Mine[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/my/bookings", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setList(r.ok ? j.bookings : []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function cancel(b: Mine) {
    if (!confirm(`Otkazati termin: ${dayLabel(b.day)} u ${b.time}?`)) return;
    const r = await fetch(`/api/my/bookings?id=${b.id}`, { method: "DELETE" });
    setMsg(r.ok ? "Termin je otkazan." : (await r.json().catch(() => ({}))).error || "Greška.");
    load();
  }

  return (
    <section className="step">
      <div className="step-h">
        <h2 className="step-t">Moji termini</h2>
      </div>
      {msg && <div className="ok-msg" role="status">{msg}</div>}
      {!list && <div className="skel" style={{ height: 80 }} />}
      {list && list.length === 0 && (
        <div className="empty">
          Nemaš zakazanih termina.
          <div style={{ marginTop: 12 }}>
            <button className="btn btn-sm" onClick={onBook}>
              Zakaži termin
            </button>
          </div>
        </div>
      )}
      <div className="list">
        {list?.map((b) => (
          <div key={b.id} className="item booked">
            <div className="item-t">
              {b.time}
              <small>{dayShort(b.day)}</small>
            </div>
            <div className="item-b">
              <div className="item-name">{dayLabel(b.day)}</div>
              {b.note && <div className="item-meta">„{b.note}“</div>}
            </div>
            <div className="item-act">
              <button className="linkbtn" onClick={() => cancel(b)}>
                Otkaži
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
