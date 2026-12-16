"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MON, WD_SHORT, dayLabel, dayParts, dayShort, icsFile } from "@/lib/format";

type Day = { day: string; weekday: number; open: boolean; free: number };
type Slot = { time: string; status: "free" | "taken" };
type Done = { day: string; time: string; startsAt: string; endsAt: string; name: string };

const LS = "frizeraj-musterija";

export default function Booking({ siteName, address, phone }: { siteName: string; address: string; phone: string }) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [tel, setTel] = useState("");
  const [note, setNote] = useState("");
  const [hp, setHp] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // zapamćeni podaci za mušterije koje se vraćaju
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(LS) || "{}");
      if (s.name) setName(s.name);
      if (s.tel) setTel(s.tel);
    } catch {}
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

  function pickTime(t: string) {
    setTime(t);
    setErr(null);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (!name) setTimeout(() => nameRef.current?.focus({ preventScroll: true }), 350);
    });
  }

  async function submit() {
    if (!day || !time) return;
    setErr(null);
    if (name.trim().length < 2) return setErr("Upiši ime.");
    if (!/^\+?[0-9][0-9 ()/-]{5,24}$/.test(tel.trim())) return setErr("Upiši ispravan broj telefona.");
    setSending(true);
    try {
      const r = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, time, name, phone: tel, note, website: hp }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error || "Zakazivanje nije uspjelo.");
        if (r.status === 409) {
          await loadSlots(day);
          loadDays().catch(() => {});
        }
        return;
      }
      try {
        localStorage.setItem(LS, JSON.stringify({ name: name.trim(), tel: tel.trim() }));
      } catch {}
      setDone({ day, time, startsAt: j.startsAt, endsAt: j.endsAt, name: name.trim() });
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

  return (
    <>
      <header className="hero">
        <div className="brand" aria-label={`${siteName} by Peja`}>
          <span className="brand-name">{siteName}</span>
          <span className="brand-by">by Peja</span>
        </div>
        <p className="hero-sub">Berbernica · {address}</p>
      </header>

      <main className="wrap">
        {done ? (
          <section className="done" aria-live="polite">
            <div className="done-ico" aria-hidden>
              ✓
            </div>
            <h2>Vidimo se!</h2>
            <p className="muted">Termin je zakazan. Peja je dobio obavještenje.</p>
            <div className="ticket">
              <div className="ticket-row">
                <span>Ime</span>
                <b>{done.name}</b>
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
              {phone && (
                <a className="btn btn-ghost" href={`tel:${phone.replace(/\s/g, "")}`} style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>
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
                  Tvoji podaci
                </h2>
              </div>
              <label className="field">
                <span className="label">Ime</span>
                <input
                  ref={nameRef}
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  placeholder="npr. Marko"
                  maxLength={80}
                />
              </label>
              <label className="field">
                <span className="label">Broj telefona</span>
                <input
                  className="input"
                  value={tel}
                  onChange={(e) => setTel(e.target.value)}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="done"
                  placeholder="067 123 456"
                  maxLength={30}
                />
              </label>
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

      {!done && (
        <div className="bar">
          <div className="bar-in">
            <p className="bar-hint">{day && time ? `${dayShort(day)} u ${time}` : "Izaberi dan i vrijeme"}</p>
            <button className="btn" disabled={!day || !time || sending} onClick={submit}>
              {sending ? "Zakazujem…" : time ? `Zakaži ${time}` : "Zakaži termin"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
