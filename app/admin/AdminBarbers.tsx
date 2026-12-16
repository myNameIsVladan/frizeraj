"use client";

import { useCallback, useEffect, useState } from "react";
import { WD_FULL, addDaysLocal, dayLabel, todayLocal } from "@/lib/format";
import { api, euro, type AdminService, type BarberServiceRow, type Override, type Schedule, type Weekly } from "./adminApi";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Sve što se podešava po frizeru: osnovno, usluge i cijene, radno vrijeme, izuzeci. Odmah se vidi na sajtu. */
export default function AdminBarbers(props: {
  barberId: string;
  setBarberId: (id: string) => void;
  say: (t: string) => void;
  onMetaChange: () => void;
}) {
  const { barberId, setBarberId, say, onMetaChange } = props;
  const [s, setS] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [ov, setOv] = useState<Override>({ day: addDaysLocal(todayLocal(), 1), is_closed: true, start_time: "09:00", end_time: "15:00", note: "" });

  const load = useCallback(() => {
    api<Schedule>(`/api/admin/schedule?barber=${barberId}`).then((r) => r.ok && setS(r.data));
  }, [barberId]);
  useEffect(load, [load]);

  if (!s) return <div className="skel" style={{ height: 300 }} />;

  const barber = s.barbers.find((b) => b.id === barberId);
  const setW = (wd: number, patch: Partial<Weekly>) =>
    setS({ ...s, weekly: s.weekly.map((w) => (w.weekday === wd ? { ...w, ...patch } : w)) });

  async function addBarber() {
    const r = await api<{ error?: string; barber?: { id: string } }>("/api/admin/barbers", {
      method: "POST",
      body: JSON.stringify({ name: newName }),
    });
    if (!r.ok || !r.data.barber) return say(r.data.error || "Greška.");
    setNewName("");
    say("Frizer dodat. Podesi mu usluge, cijene i radno vrijeme ispod.");
    onMetaChange();
    setBarberId(r.data.barber.id);
  }

  async function saveBarber(patch: { name?: string; active?: boolean; slot_minutes?: number | null }) {
    if (!barber) return;
    const r = await api<{ error?: string }>("/api/admin/barbers", {
      method: "POST",
      body: JSON.stringify({ id: barber.id, name: barber.name, ...patch }),
    });
    say(r.ok ? "Sačuvano." : r.data.error || "Greška.");
    load();
    onMetaChange();
  }

  async function saveWeekly() {
    if (!s) return;
    setBusy(true);
    setErr(null);
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "PUT",
      body: JSON.stringify({ barberId, weekly: s.weekly }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Radno vrijeme sačuvano.");
  }

  async function addOverride() {
    const r = await api<{ error?: string }>("/api/admin/schedule", { method: "POST", body: JSON.stringify({ ...ov, barberId }) });
    if (!r.ok) return say(r.data.error || "Greška.");
    say("Sačuvano.");
    load();
  }

  async function removeOverride(day: string) {
    await api(`/api/admin/schedule?day=${day}&barber=${barberId}`, { method: "DELETE" });
    say("Obrisano.");
    load();
  }

  return (
    <>
      <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Frizer">
        {s.barbers.map((b) => (
          <button key={b.id} className="chip-btn barber-chip" aria-pressed={b.id === barberId} onClick={() => setBarberId(b.id)} style={{ opacity: b.active ? 1 : 0.6 }}>
            <span className="avatar" aria-hidden>
              {b.name.slice(0, 1).toUpperCase()}
            </span>
            {b.name}
            {!b.active && <small>sakriven</small>}
          </button>
        ))}
      </div>

      <div className="card">
        <h3>Novi frizer</h3>
        <div className="row" style={{ alignItems: "end" }}>
          <label className="field" style={{ marginBottom: 0 }}>
            <span className="label">Ime</span>
            <input className="input input-sm" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Marko" maxLength={40} />
          </label>
          <button className="btn btn-dark btn-sm" style={{ flex: "none" }} onClick={addBarber} disabled={newName.trim().length < 2}>
            Dodaj
          </button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Novi frizer odmah dobija početno radno vrijeme i sve usluge; sve podešavaš ispod. Mušterije ga vide čim ga dodaš.
        </p>
      </div>

      {barber && (
        <BarberBasics
          key={barber.id}
          name={barber.name}
          active={barber.active}
          slot={barber.slot_minutes}
          globalSlot={s.settings.slot_minutes}
          onSave={saveBarber}
        />
      )}

      <div className="card">
        <h3>Usluge i cijene{barber ? `: ${barber.name}` : ""}</h3>
        <p className="muted" style={{ marginTop: -4 }}>
          Isključi uslugu koju ovaj frizer ne radi. Ako ostaviš cijenu praznom, važi opšta cijena usluge. Promjena se odmah vidi na sajtu.
        </p>
        <div className="list">
          {s.services.map((sv) => (
            <BarberServiceRowView
              key={`${barberId}-${sv.id}`}
              barberId={barberId}
              sv={sv}
              row={s.barberServices.find((r) => r.service_id === sv.id)}
              say={say}
              onSaved={load}
            />
          ))}
          {s.services.length === 0 && <div className="empty">Prvo dodaj usluge u tabu Opšte.</div>}
        </div>
      </div>

      <div className="card">
        <h3>Radno vrijeme{barber ? `: ${barber.name}` : ""}</h3>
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
        {err && <div className="err">{err}</div>}
        <button className="btn" style={{ marginTop: 10 }} onClick={saveWeekly} disabled={busy}>
          {busy ? "Čuvam…" : "Sačuvaj radno vrijeme"}
        </button>
      </div>

      <div className="card">
        <h3>Neradni dani i izuzeci{barber ? `: ${barber.name}` : ""}</h3>
        <p className="muted" style={{ marginTop: -4 }}>Praznici, odmor ili dan kad radi drugačije.</p>
        <div className="row">
          <label className="field">
            <span className="label">Datum</span>
            <input className="input input-sm" type="date" value={ov.day} onChange={(e) => setOv({ ...ov, day: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Šta</span>
            <select className="input input-sm" value={ov.is_closed ? "z" : "o"} onChange={(e) => setOv({ ...ov, is_closed: e.target.value === "z" })}>
              <option value="z">Ne radi</option>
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
    </>
  );
}

/* ---------------- osnovno o frizeru ---------------- */

function BarberBasics(props: {
  name: string;
  active: boolean;
  slot: number | null;
  globalSlot: number;
  onSave: (p: { name?: string; active?: boolean; slot_minutes?: number | null }) => void;
}) {
  const [name, setName] = useState(props.name);
  const [slot, setSlot] = useState<string>(props.slot === null ? "" : String(props.slot));
  const dirty = name.trim() !== props.name || slot !== (props.slot === null ? "" : String(props.slot));

  return (
    <div className="card">
      <h3>Osnovno</h3>
      <label className="field">
        <span className="label">Ime</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </label>
      <label className="field">
        <span className="label">Trajanje jednog termina</span>
        <select className="input" value={slot} onChange={(e) => setSlot(e.target.value)}>
          <option value="">Kao opšte ({props.globalSlot} min)</option>
          {[15, 20, 30, 40, 45, 60].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
      </label>
      <label className="switch" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={props.active} onChange={(e) => props.onSave({ active: e.target.checked })} />
        <span>Prikaži na sajtu (mušterije ga mogu izabrati)</span>
      </label>
      {dirty && (
        <button className="btn btn-sm" style={{ width: "100%" }} onClick={() => props.onSave({ name: name.trim(), slot_minutes: slot === "" ? null : Number(slot) })}>
          Sačuvaj
        </button>
      )}
    </div>
  );
}

/* ---------------- usluga za frizera ---------------- */

function BarberServiceRowView(props: {
  barberId: string;
  sv: AdminService;
  row: BarberServiceRow | undefined;
  say: (t: string) => void;
  onSaved: () => void;
}) {
  const { barberId, sv, row, say, onSaved } = props;
  const [enabled, setEnabled] = useState(row?.enabled ?? true);
  const [price, setPrice] = useState(row?.price_eur == null ? "" : String(row.price_eur));

  async function save(nextEnabled: boolean, nextPrice: string) {
    const v = nextPrice.trim() === "" ? null : Number(nextPrice.replace(",", "."));
    if (v !== null && Number.isNaN(v)) return say("Cijena nije broj.");
    const r = await api<{ error?: string }>("/api/admin/barber-services", {
      method: "POST",
      body: JSON.stringify({ barberId, serviceId: sv.id, enabled: nextEnabled, price_eur: v }),
    });
    say(r.ok ? "Sačuvano. Vidi se na sajtu." : r.data.error || "Greška.");
    onSaved();
  }

  return (
    <div className="item" style={{ alignItems: "center", flexWrap: "wrap", opacity: enabled && sv.active ? 1 : 0.6 }}>
      <label className="switch" style={{ flex: 1, minWidth: 150 }}>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            save(e.target.checked, price);
          }}
        />
        <span>
          <b>{sv.name}</b>
          {!sv.active && <span className="muted"> (isključena opšte)</span>}
        </span>
      </label>
      <input
        className="input input-sm"
        style={{ width: 120, flex: "none" }}
        inputMode="decimal"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        onBlur={() => price !== (row?.price_eur == null ? "" : String(row.price_eur)) && save(enabled, price)}
        placeholder={sv.price_eur === null ? "cijena €" : `opšte ${euro(sv.price_eur)}`}
        aria-label={`Cijena: ${sv.name}`}
        disabled={!enabled}
      />
    </div>
  );
}
