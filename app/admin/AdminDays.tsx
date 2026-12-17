"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MON_FULL, addDaysLocal, dayParts, todayLocal, whenLabel } from "@/lib/format";
import { api, windowsLabel, type ContactEntry, type DayState, type Weekly, type Window } from "./adminApi";
import WindowsEditor from "./WindowsEditor";

const DEFAULT_WINDOWS: Window[] = [
  { start: "10:00", end: "13:00" },
  { start: "16:00", end: "19:30" },
];
const HEAD = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"];

const monthOf = (day: string) => day.slice(0, 7);
const firstOfMonth = (m: string) => `${m}-01`;
function monthShift(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
function lastOfMonth(m: string) {
  return addDaysLocal(firstOfMonth(monthShift(m, 1)), -1);
}

/** Kalendar za otvaranje dana: izaberi bilo koje datume, podesi periode i otvori, zatvori ili vrati na redovno. */
export default function AdminDays(props: {
  barberId: string;
  barberName: string;
  weekly: Weekly[];
  say: (t: string) => void;
  onChanged: () => void;
  onContact: (title: string, people: ContactEntry[], template: "cancel") => void;
}) {
  const { barberId, barberName, weekly, say, onChanged, onContact } = props;
  const today = todayLocal();
  const [month, setMonth] = useState(monthOf(today));
  const [states, setStates] = useState<Record<string, DayState>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [windows, setWindows] = useState<Window[]>(DEFAULT_WINDOWS);
  const [cancelBookings, setCancelBookings] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ days: DayState[] }>(`/api/admin/days?barber=${barberId}&from=${firstOfMonth(month)}&to=${lastOfMonth(month)}`);
    if (r.ok) setStates(Object.fromEntries(r.data.days.map((d) => [d.day, d])));
  }, [barberId, month]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setSelected([]);
  }, [barberId]);

  /** Periodi za novi izbor: kako taj dan već radi, ili po redovnom rasporedu, ili 09-17. */
  function suggest(day: string): Window[] {
    const st = states[day];
    if (st?.windows.length) return st.windows;
    const wk = weekly.find((w) => w.weekday === dayParts(day).wd);
    return wk?.is_open && wk.windows.length ? wk.windows : DEFAULT_WINDOWS;
  }

  function pick(days: string[]) {
    const list = days.filter((d) => d >= today).sort();
    if (!list.length) return;
    setSelected(list);
    setWindows(suggest(list[0]).map((w) => ({ ...w })));
    setMonth(monthOf(list[0]));
  }

  function toggle(day: string) {
    if (day < today) return;
    if (selected.includes(day)) return setSelected(selected.filter((d) => d !== day));
    if (selected.length === 0) setWindows(suggest(day).map((w) => ({ ...w })));
    setSelected([...selected, day].sort());
  }

  const cells = useMemo(() => {
    const first = firstOfMonth(month);
    const offset = (dayParts(first).wd + 6) % 7; // ponedjeljak prvi
    const n = Number(lastOfMonth(month).slice(8));
    return [...Array(offset).fill(null), ...Array.from({ length: n }, (_, i) => addDaysLocal(first, i))] as (string | null)[];
  }, [month]);

  const bookedInSelection = selected.reduce((sum, d) => sum + (states[d]?.booked ?? 0), 0);
  const [yy, mm] = month.split("-").map(Number);

  async function run(mode: "open" | "close" | "reset") {
    if (!selected.length) return;
    setBusy(true);
    const r = await api<{ error?: string; days?: number; cancelled?: { name: string; phone: string | null; email: string | null; startsAt: string }[] }>(
      "/api/admin/open-days",
      {
        method: "POST",
        body: JSON.stringify({
          barberId,
          days: selected,
          mode,
          windows: mode === "open" ? windows : undefined,
          cancelBookings: mode === "close" ? cancelBookings : false,
          reason: mode === "close" && cancelBookings ? reason : null,
        }),
      },
    );
    setBusy(false);
    if (!r.ok) return say(r.data.error || "Greška.");
    const n = r.data.days ?? selected.length;
    say(mode === "open" ? `Otvoreno dana: ${n}.` : mode === "close" ? `Zatvoreno dana: ${n}.` : `Vraćeno na redovni raspored: ${n}.`);
    const cancelled = r.data.cancelled ?? [];
    setSelected([]);
    setCancelBookings(false);
    setReason("");
    await load();
    onChanged();
    if (cancelled.length) {
      onContact(
        "Javi mušterijama koje si otkazao",
        cancelled.map((c) => ({ name: c.name, phone: c.phone, email: c.email, when: whenLabel(c.startsAt) })),
        "cancel",
      );
    }
  }

  const quick: [string, string[]][] = [
    ["Danas", [today]],
    ["Sjutra", [addDaysLocal(today, 1)]],
    ["Sjutra i prekosjutra", [addDaysLocal(today, 1), addDaysLocal(today, 2)]],
    ["Narednih 7 dana", Array.from({ length: 7 }, (_, i) => addDaysLocal(today, i + 1))],
  ];

  return (
    <div className="card">
      <h3>Otvori dane: {barberName}</h3>
      <p className="muted" style={{ marginTop: -4 }}>
        Dodirni dane koje želiš (jedan, nekoliko ili cijeli mjesec), podesi periode rada i otvori ih. Možeš unaprijed za koliko god dana hoćeš.
      </p>

      <div className="chips" style={{ marginBottom: 10 }} role="group" aria-label="Brzi izbor dana">
        {quick.map(([label, days]) => (
          <button key={label} type="button" className="chip-btn preset" onClick={() => pick(days)}>
            {label}
          </button>
        ))}
      </div>

      <div className="mg-head">
        <button type="button" className="navbtn" onClick={() => setMonth(monthShift(month, -1))} aria-label="Prethodni mjesec" disabled={month <= monthOf(today)}>
          ‹
        </button>
        <b>
          {MON_FULL[mm - 1]} {yy}.
        </b>
        <button type="button" className="navbtn" onClick={() => setMonth(monthShift(month, 1))} aria-label="Sljedeći mjesec">
          ›
        </button>
      </div>
      <div className="mg" role="grid" aria-label="Kalendar">
        {HEAD.map((h) => (
          <span key={h} className="mg-wd">
            {h}
          </span>
        ))}
        {cells.map((day, i) => {
          if (!day) return <span key={`e${i}`} />;
          const st = states[day];
          const past = day < today;
          const isSel = selected.includes(day);
          return (
            <button
              key={day}
              type="button"
              disabled={past}
              onClick={() => toggle(day)}
              aria-pressed={isSel}
              aria-label={`${day}${st ? (st.state === "open" ? ", otvoreno " + windowsLabel(st.windows) : ", zatvoreno") : ""}${st?.booked ? `, zakazano ${st.booked}` : ""}`}
              className={`mg-day ${st?.state === "open" ? "is-open" : "is-closed"} ${st?.source === "override" ? "is-custom" : ""} ${day === today ? "is-today" : ""}`}
            >
              <span>{Number(day.slice(8))}</span>
              {st && st.booked > 0 && <small className="mg-n">{st.booked}</small>}
            </button>
          );
        })}
      </div>
      <p className="mg-legend">
        <span className="dot dot-open" /> otvoreno <span className="dot dot-custom" /> ti si podesio <span className="dot dot-closed" /> zatvoreno · broj = zakazano
      </p>

      {selected.length > 0 ? (
        <div className="mg-panel">
          <div className="row" style={{ alignItems: "center", marginBottom: 8 }}>
            <b>Izabrano: {selected.length} {selected.length === 1 ? "dan" : "dana"}</b>
            <button type="button" className="linkbtn" style={{ textAlign: "right" }} onClick={() => setSelected([])}>
              Poništi izbor
            </button>
          </div>
          <p className="label">Periodi rada tih dana</p>
          <WindowsEditor value={windows} onChange={setWindows} />
          <button type="button" className="btn" style={{ marginTop: 10 }} disabled={busy || !windows.length} onClick={() => run("open")}>
            Otvori izabrane dane
            {windows.length ? ` (${windowsLabel(windows)})` : ""}
          </button>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px dashed var(--linija)" }}>
            {bookedInSelection > 0 && (
              <>
                <label className="switch">
                  <input type="checkbox" checked={cancelBookings} onChange={(e) => setCancelBookings(e.target.checked)} />
                  <span>
                    Zatvaranjem otkaži i zakazane termine ({bookedInSelection}) i javi mušterijama
                  </span>
                </label>
                {cancelBookings && (
                  <label className="field">
                    <span className="label">Razlog (vidi ga i mušterija)</span>
                    <input className="input input-sm" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="npr. Iskrsnulo mi je nešto" />
                  </label>
                )}
              </>
            )}
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run("close")}>
                Zatvori (ne radim)
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run("reset")}>
                Vrati na redovno
              </button>
            </div>
            {bookedInSelection > 0 && !cancelBookings && (
              <p className="muted" style={{ marginBottom: 0 }}>
                Zatvaranje bez otkazivanja ostavlja već zakazane termine ({bookedInSelection}); samo se ne mogu zakazati novi.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="muted" style={{ marginBottom: 0 }}>Dodirni datume u kalendaru da ih izabereš.</p>
      )}
    </div>
  );
}
