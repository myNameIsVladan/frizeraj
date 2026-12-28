"use client";

import { useEffect, useState } from "react";
import { contactLinks, fill } from "@/lib/contact";
import { dayLabel, whenLabel } from "@/lib/format";
import { api, windowsLabel, type AdminBooking, type ContactEntry, type DayData, type Window } from "./adminApi";
import TimeInput from "./TimeInput";

/* ---------------- javi mušteriji ---------------- */

/** Spisak mušterija sa dugmadima za poziv, WhatsApp i mejl; poruka se može izmijeniti. */
export function ContactSheet(props: { title: string; people: ContactEntry[]; template: string; hint?: string; onClose: () => void }) {
  const [text, setText] = useState(props.template);
  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>{props.title}</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {props.hint ?? "Izaberi kako da mu javiš. Poruka je gotova, možeš je izmijeniti."}
      </p>
      <label className="field">
        <span className="label">Poruka (riječi u zagradama {"{ }"} se popune za svakog)</span>
        <textarea className="input" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {props.people.map((p, i) => {
        const msg = fill(text, p);
        const links = contactLinks(p, msg, "Tvoj termin");
        return (
          <div key={i} className="contact-person">
            <b>{p.name}</b>
            <div className="muted">{p.when}</div>
            {links.length === 0 ? (
              <div className="muted">Nema ni telefon ni mejl. Javi mu se drugim putem.</div>
            ) : (
              <div className="contact-btns">
                {links.map((l) => (
                  <a key={l.key} href={l.href} className={l.key === "whatsapp" ? "primary" : ""} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
                    {l.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button className="btn btn-ghost" onClick={props.onClose} style={{ marginTop: 8 }}>
        Gotovo
      </button>
    </>
  );
}

/* ---------------- otkaži termin ---------------- */

const REASONS = ["Iskrsnulo mi je nešto", "Bolestan sam", "Ne radim taj dan"];

export function CancelSheet(props: {
  booking: AdminBooking;
  onDone: (reason: string) => void;
  onClose: () => void;
  say: (t: string) => void;
}) {
  const { booking: b } = props;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    const r = await api<{ error?: string }>(`/api/admin/bookings?id=${b.id}&reason=${encodeURIComponent(reason)}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return props.say(r.data.error || "Greška.");
    props.onDone(reason.trim());
  }

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Otkaži termin</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {b.name}, {whenLabel(b.starts_at)}. Termin se oslobađa, a potom ti nudimo da mu javiš.
      </p>
      <div className="chips" style={{ marginBottom: 10 }}>
        {REASONS.map((r) => (
          <button key={r} type="button" className="chip-btn preset" onClick={() => setReason(r)} aria-pressed={reason === r}>
            {r}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="label">
          Razlog <span className="muted">(vidi ga i mušterija u profilu)</span>
        </span>
        <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
      </label>
      <button className="btn" onClick={go} disabled={busy}>
        {busy ? "Otkazujem…" : "Otkaži termin"}
      </button>
      <button className="linkbtn" style={{ width: "100%", marginTop: 6 }} onClick={props.onClose}>
        Nazad
      </button>
    </>
  );
}

/* ---------------- pomjeri termin ---------------- */

export function MoveSheet(props: {
  booking: AdminBooking;
  barberId: string;
  day: string;
  onDone: (to: string) => void;
  onClose: () => void;
  say: (t: string) => void;
}) {
  const { booking: b, barberId } = props;
  const [day, setDay] = useState(props.day);
  const [time, setTime] = useState("");
  const [data, setData] = useState<DayData | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    api<DayData>(`/api/admin/day?day=${day}&barber=${barberId}`).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [day, barberId]);

  async function go(force = false) {
    if (!time) return props.say("Izaberi novo vrijeme.");
    setBusy(true);
    setConflict(null);
    const r = await api<{ error?: string; code?: string; conflicts?: { name: string; time: string }[]; to?: string }>("/api/admin/bookings/move", {
      method: "POST",
      body: JSON.stringify({ id: b.id, day, time, force }),
    });
    setBusy(false);
    if (r.ok) return props.onDone(r.data.to ?? "");
    if (r.data.code === "overlap") return setConflict(r.data.conflicts?.map((c) => `${c.time} ${c.name}`).join(", ") || "drugi termin");
    props.say(r.data.error || "Greška.");
  }

  const free = data?.slots.filter((s) => s.status === "free") ?? [];

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Pomjeri termin</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {b.name}, sada {whenLabel(b.starts_at)}. Izaberi novi dan i sat, pa mu javi.
      </p>
      <label className="field">
        <span className="label">Novi dan</span>
        <input className="input" type="date" value={day} onChange={(e) => { setDay(e.target.value); setTime(""); }} />
      </label>
      <p className="label">Slobodni termini {data ? `(${dayLabel(day)})` : ""}</p>
      {!data && <div className="skel" style={{ height: 48 }} />}
      {data && free.length === 0 && <p className="muted">Nema slobodnih termina po rasporedu. Upiši vrijeme ručno ispod.</p>}
      <div className="times" style={{ marginBottom: 12 }}>
        {free.map((s) => (
          <button key={s.time} type="button" className="time" aria-pressed={time === s.time} onClick={() => setTime(s.time)}>
            {s.time}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="label">Ili upiši tačno vrijeme</span>
        <TimeInput value={time} onChange={setTime} label="Novo vrijeme" small={false} />
      </label>
      {conflict ? (
        <div className="err">
          Preklapa se sa: {conflict}.
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn btn-sm" onClick={() => go(true)} disabled={busy}>
              Svejedno pomjeri
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setConflict(null)}>
              Izaberi drugo
            </button>
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => go(false)} disabled={busy || !time}>
          {busy ? "Pomjeram…" : "Pomjeri termin"}
        </button>
      )}
      <button className="linkbtn" style={{ width: "100%", marginTop: 6 }} onClick={props.onClose}>
        Nazad
      </button>
    </>
  );
}

/* ---------------- produži termin ---------------- */

export type ExtendResponse = {
  error?: string;
  changes?: { id: string; name: string; phone: string | null; email: string | null; from: string; to: string }[];
  hours?: { before: Window[]; after: Window[] } | null;
};

const timeOf = (iso: string) => whenLabel(iso).split(" u ").pop();

export type Changes = NonNullable<ExtendResponse["changes"]>;

/** Ko se pomjera i kako se mijenja radno vrijeme, prije potvrde. */
export function ShiftPreview({ changes, hours }: { changes: Changes; hours: ExtendResponse["hours"] }) {
  return (
    <div style={{ marginBottom: 12 }}>
      {changes.length === 0 ? (
        <p className="muted">Nijedan zakazani termin se ne pomjera.</p>
      ) : (
        <>
          <p className="label">Pomjeraju se</p>
          {changes.map((c) => (
            <div key={c.id}>
              <b>{timeOf(c.from)} → {timeOf(c.to)}</b> {c.name}
            </div>
          ))}
        </>
      )}
      {hours && (
        <p className="muted">
          Radno vrijeme tog dana: {windowsLabel(hours.before)} → <b>{windowsLabel(hours.after)}</b>
        </p>
      )}
    </div>
  );
}

export function ExtendSheet(props: {
  booking: AdminBooking;
  onDone: (r: ExtendResponse) => void;
  onClose: () => void;
  say: (t: string) => void;
}) {
  const { booking: b } = props;
  const [minutes, setMinutes] = useState(String(b.minutes + 10));
  const [plan, setPlan] = useState<ExtendResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Number(minutes);
  const valid = Number.isInteger(n) && n >= 5 && n <= 240 && n !== b.minutes;
  const send = (preview: boolean) =>
    api<ExtendResponse>("/api/admin/bookings/extend", { method: "POST", body: JSON.stringify({ id: b.id, minutes: n, preview }) });

  useEffect(() => {
    let live = true;
    setPlan(null);
    if (!valid) return;
    const t = setTimeout(() => send(true).then((r) => live && setPlan(r.data)), 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [minutes]);

  async function go() {
    setBusy(true);
    const r = await send(false);
    setBusy(false);
    if (!r.ok) return props.say(r.data.error || "Greška.");
    props.onDone(r.data);
  }

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Koliko traje termin</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {b.name}, {whenLabel(b.starts_at)}, sada {b.minutes} min.
      </p>
      <div className="chips" style={{ marginBottom: 10 }}>
        {[5, 10, 15, 20, 30].map((x) => (
          <button key={x} type="button" className="chip-btn preset" onClick={() => setMinutes(String(b.minutes + x))} aria-pressed={n === b.minutes + x}>
            +{x}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="label">Ukupno minuta</span>
        <input className="input" type="number" inputMode="numeric" min={5} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </label>
      {plan?.error && <div className="err">{plan.error}</div>}
      {plan?.changes && <ShiftPreview changes={plan.changes} hours={plan.hours} />}
      <button className="btn" onClick={go} disabled={busy || !valid || !plan?.changes}>
        {busy ? "Čuvam…" : "Potvrdi"}
      </button>
      <button className="linkbtn" style={{ width: "100%", marginTop: 6 }} onClick={props.onClose}>
        Nazad
      </button>
    </>
  );
}

/* ---------------- zatvori dan ---------------- */

export function CloseDaySheet(props: {
  day: string;
  barberId: string;
  bookings: number;
  onDone: (cancelled: ContactEntry[]) => void;
  onClose: () => void;
  say: (t: string) => void;
}) {
  const [cancel, setCancel] = useState(props.bookings > 0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    const r = await api<{ error?: string; cancelled?: { name: string; phone: string | null; email: string | null; startsAt: string }[] }>("/api/admin/open-days", {
      method: "POST",
      body: JSON.stringify({ barberId: props.barberId, days: [props.day], mode: "close", cancelBookings: cancel, reason: cancel ? reason : null }),
    });
    setBusy(false);
    if (!r.ok) return props.say(r.data.error || "Greška.");
    props.say(cancel && props.bookings ? "Dan je zatvoren, termini otkazani." : "Dan je zatvoren za zakazivanje.");
    props.onDone((r.data.cancelled ?? []).map((c) => ({ name: c.name, phone: c.phone, email: c.email, when: whenLabel(c.startsAt) })));
  }

  return (
    <>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--f-serif)" }}>Zatvori dan</h3>
      <p className="muted" style={{ marginTop: 0 }}>{dayLabel(props.day)}. Niko više ne može da zakaže taj dan.</p>
      {props.bookings > 0 ? (
        <>
          <label className="switch" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={cancel} onChange={(e) => setCancel(e.target.checked)} />
            <span>
              Otkaži i zakazane termine ({props.bookings}) i javi mušterijama
            </span>
          </label>
          {cancel && (
            <label className="field">
              <span className="label">Razlog (vidi ga i mušterija)</span>
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="npr. Iskrsnulo mi je nešto" />
            </label>
          )}
          {!cancel && <p className="muted">Zakazani termini ostaju; samo se ne mogu zakazati novi.</p>}
        </>
      ) : (
        <p className="muted">Taj dan nema zakazanih termina.</p>
      )}
      <button className="btn" onClick={go} disabled={busy}>
        {busy ? "Zatvaram…" : "Zatvori dan"}
      </button>
      <button className="linkbtn" style={{ width: "100%", marginTop: 6 }} onClick={props.onClose}>
        Nazad
      </button>
    </>
  );
}
