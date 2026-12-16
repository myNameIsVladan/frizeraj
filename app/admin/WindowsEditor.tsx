"use client";

import { fromMin, toMin } from "@/lib/time";
import type { Window } from "./adminApi";

const PRESETS: { label: string; windows: Window[] }[] = [
  { label: "09–17", windows: [{ start: "09:00", end: "17:00" }] },
  { label: "Prije podne 09–13", windows: [{ start: "09:00", end: "13:00" }] },
  { label: "Poslije podne 15–19", windows: [{ start: "15:00", end: "19:00" }] },
  {
    label: "09–12 i 16–19",
    windows: [
      { start: "09:00", end: "12:00" },
      { start: "16:00", end: "19:00" },
    ],
  },
];

/** Uređivač perioda rada u danu: jedan ili više "od–do", npr. 09–11 i 15–17. */
export default function WindowsEditor(props: {
  value: Window[];
  onChange: (w: Window[]) => void;
  presets?: boolean;
}) {
  const { value, onChange } = props;
  const set = (i: number, patch: Partial<Window>) => onChange(value.map((w, k) => (k === i ? { ...w, ...patch } : w)));

  function add() {
    const last = value[value.length - 1];
    const start = last ? Math.min(toMin(last.end) + 60, 22 * 60) : 9 * 60;
    onChange([...value, { start: fromMin(start), end: fromMin(Math.min(start + 120, 23 * 60 + 30)) }]);
  }

  const bad = value.some((w) => toMin(w.end) <= toMin(w.start));

  return (
    <div className="windows">
      {props.presets !== false && (
        <div className="chips" style={{ marginBottom: 10 }} role="group" aria-label="Brzi izbor">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" className="chip-btn preset" onClick={() => onChange(p.windows.map((w) => ({ ...w })))}>
              {p.label}
            </button>
          ))}
        </div>
      )}
      {value.length === 0 && <p className="muted" style={{ margin: "0 0 8px" }}>Nema perioda. Dodaj bar jedan.</p>}
      {value.map((w, i) => (
        <div key={i} className="win-row">
          <input className="input input-sm" type="time" step={300} value={w.start} onChange={(e) => set(i, { start: e.target.value })} aria-label={`Period ${i + 1}: od`} />
          <span aria-hidden>–</span>
          <input className="input input-sm" type="time" step={300} value={w.end} onChange={(e) => set(i, { end: e.target.value })} aria-label={`Period ${i + 1}: do`} />
          <button type="button" className="linkbtn win-x" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Ukloni period ${i + 1}`}>
            ✕
          </button>
        </div>
      ))}
      {bad && <div className="err" style={{ margin: "8px 0" }}>Kraj perioda mora biti poslije početka.</div>}
      {value.length < 6 && (
        <button type="button" className="linkbtn" onClick={add}>
          + Dodaj još jedan period
        </button>
      )}
    </div>
  );
}
