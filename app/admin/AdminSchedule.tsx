"use client";

import { useCallback, useEffect, useState } from "react";
import { WD_FULL, addDaysLocal, dayLabel, todayLocal } from "@/lib/format";
import { api, euro, type AdminBarber, type AdminService, type Override, type Schedule, type Weekly } from "./adminApi";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function AdminSchedule(props: {
  barberId: string;
  setBarberId: (id: string) => void;
  say: (t: string) => void;
  onMetaChange: () => void;
}) {
  const { barberId, setBarberId, say, onMetaChange } = props;
  const [s, setS] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ov, setOv] = useState<Override>({ day: addDaysLocal(todayLocal(), 1), is_closed: true, start_time: "09:00", end_time: "15:00", note: "" });

  const load = useCallback(() => {
    api<Schedule>(`/api/admin/schedule?barber=${barberId}`).then((r) => r.ok && setS(r.data));
  }, [barberId]);
  useEffect(load, [load]);

  if (!s) return <div className="skel" style={{ height: 300 }} />;

  const setW = (wd: number, patch: Partial<Weekly>) =>
    setS({ ...s, weekly: s.weekly.map((w) => (w.weekday === wd ? { ...w, ...patch } : w)) });
  const setSet = (patch: Partial<Schedule["settings"]>) => setS({ ...s, settings: { ...s.settings, ...patch } });
  const barber = s.barbers.find((b) => b.id === barberId);

  async function save() {
    if (!s) return;
    setBusy(true);
    setErr(null);
    const r = await api<{ error?: string }>("/api/admin/schedule", {
      method: "PUT",
      body: JSON.stringify({ barberId, settings: s.settings, weekly: s.weekly }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Raspored i pravila sačuvani.");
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
      {s.demo && (
        <div className="err" style={{ background: "#fff3d6", borderColor: "#e8cf8f", color: "#5b4410" }}>
          Demo režim: podaci se čuvaju samo dok server radi. Poveži Supabase da bi se trajno čuvali.
        </div>
      )}

      {s.barbers.filter((b) => b.active).length > 1 && (
        <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Frizer">
          {s.barbers
            .filter((b) => b.active)
            .map((b) => (
              <button key={b.id} className="chip-btn" aria-pressed={b.id === barberId} onClick={() => setBarberId(b.id)}>
                {b.name}
              </button>
            ))}
        </div>
      )}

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
      </div>

      <div className="card">
        <h3>Pravila</h3>
        <label className="field">
          <span className="label">Trajanje jednog termina</span>
          <select className="input" value={s.settings.slot_minutes} onChange={(e) => setSet({ slot_minutes: Number(e.target.value) })}>
            {[15, 20, 30, 40, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Najkasnije zakazivanje prije termina</span>
          <select className="input" value={s.settings.min_notice_minutes} onChange={(e) => setSet({ min_notice_minutes: Number(e.target.value) })}>
            {[0, 30, 60, 120, 180, 720, 1440].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "bez ograničenja" : m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : "dan ranije"}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Koliko dana unaprijed može da se zakaže</span>
          <select className="input" value={s.settings.horizon_days} onChange={(e) => setSet({ horizon_days: Number(e.target.value) })}>
            {[7, 14, 21, 30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} dana
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Mušterija može sama da otkaže do</span>
          <select className="input" value={s.settings.cancel_notice_minutes} onChange={(e) => setSet({ cancel_notice_minutes: Number(e.target.value) })}>
            {[0, 30, 60, 120, 180, 360, 720, 1440].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "bilo kad prije termina" : m < 60 ? `${m} min prije` : m < 1440 ? `${m / 60} h prije` : "dan prije"}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Upozori me kad neko otkaže zaredom</span>
          <select className="input" value={s.settings.cancel_flag_after} onChange={(e) => setSet({ cancel_flag_after: Number(e.target.value) })}>
            <option value={0}>nikad</option>
            {[2, 3, 4].map((m) => (
              <option key={m} value={m}>
                {m} puta
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Automatski blokiraj nalog nakon nedolazaka zaredom</span>
          <select className="input" value={s.settings.noshow_block_after} onChange={(e) => setSet({ noshow_block_after: Number(e.target.value) })}>
            <option value={0}>ne blokiraj automatski</option>
            {[1, 2, 3, 4].map((m) => (
              <option key={m} value={m}>
                {m === 1 ? "1 nedolazak" : `${m} nedolaska`}
              </option>
            ))}
          </select>
        </label>
        {err && <div className="err">{err}</div>}
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "Čuvam…" : "Sačuvaj radno vrijeme i pravila"}
        </button>
      </div>

      <div className="card">
        <h3>Neradni dani i izuzeci{barber ? `: ${barber.name}` : ""}</h3>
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

      <ServicesCard services={s.services} say={say} onChange={() => { load(); onMetaChange(); }} />
      <BarbersCard barbers={s.barbers} say={say} onChange={() => { load(); onMetaChange(); }} />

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

/* ---------------- usluge ---------------- */

function ServicesCard({ services, say, onChange }: { services: AdminService[]; say: (t: string) => void; onChange: () => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");

  async function add() {
    const r = await api<{ error?: string }>("/api/admin/services", {
      method: "POST",
      body: JSON.stringify({ name, price_eur: price.trim() === "" ? null : Number(price.replace(",", ".")) }),
    });
    if (!r.ok) return say(r.data.error || "Greška.");
    setName("");
    setPrice("");
    say("Usluga dodata.");
    onChange();
  }

  return (
    <div className="card">
      <h3>Usluge</h3>
      <p className="muted" style={{ marginTop: -4 }}>
        Mušterija bira jednu uslugu pri zakazivanju. Svi termini su iste dužine; cijena je neobavezna.
      </p>
      <div className="list">
        {services.map((sv) => (
          <ServiceRow key={sv.id} sv={sv} say={say} onChange={onChange} />
        ))}
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: "end" }}>
        <label className="field" style={{ flex: 2, marginBottom: 0 }}>
          <span className="label">Nova usluga</span>
          <input className="input input-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="npr. Dječije šišanje" maxLength={60} />
        </label>
        <label className="field" style={{ flex: 1, marginBottom: 0 }}>
          <span className="label">Cijena €</span>
          <input className="input input-sm" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="—" />
        </label>
      </div>
      <button className="btn btn-dark btn-sm" style={{ width: "100%", marginTop: 10 }} onClick={add} disabled={name.trim().length < 2}>
        Dodaj uslugu
      </button>
    </div>
  );
}

function ServiceRow({ sv, say, onChange }: { sv: AdminService; say: (t: string) => void; onChange: () => void }) {
  const [name, setName] = useState(sv.name);
  const [price, setPrice] = useState(sv.price_eur === null ? "" : String(sv.price_eur));
  const [active, setActive] = useState(sv.active);
  const dirty = name !== sv.name || price !== (sv.price_eur === null ? "" : String(sv.price_eur)) || active !== sv.active;

  async function save() {
    const r = await api<{ error?: string }>("/api/admin/services", {
      method: "POST",
      body: JSON.stringify({ id: sv.id, name, price_eur: price.trim() === "" ? null : Number(price.replace(",", ".")), active }),
    });
    say(r.ok ? "Sačuvano." : r.data.error || "Greška.");
    onChange();
  }
  async function remove() {
    if (!confirm(`Obrisati uslugu „${sv.name}“? Stari termini zadržavaju naziv.`)) return;
    await api(`/api/admin/services?id=${sv.id}`, { method: "DELETE" });
    say("Usluga obrisana.");
    onChange();
  }

  return (
    <div className="item" style={{ flexWrap: "wrap", opacity: active ? 1 : 0.65 }}>
      <div className="item-b" style={{ minWidth: 140 }}>
        <input className="input input-sm" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Naziv usluge" />
      </div>
      <input className="input input-sm" style={{ width: 84, flex: "none" }} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="€" aria-label="Cijena" />
      <label className="switch" style={{ minHeight: 44 }}>
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        <span className="muted">aktivna</span>
      </label>
      <div className="item-act" style={{ flexDirection: "row", gap: 14, width: "100%", justifyContent: "flex-end" }}>
        {sv.price_eur !== null && !dirty && <span className="muted" style={{ marginRight: "auto" }}>{euro(sv.price_eur)}</span>}
        {dirty && (
          <button className="linkbtn" onClick={save}>
            Sačuvaj
          </button>
        )}
        <button className="linkbtn" onClick={remove}>
          Obriši
        </button>
      </div>
    </div>
  );
}

/* ---------------- frizeri ---------------- */

function BarbersCard({ barbers, say, onChange }: { barbers: AdminBarber[]; say: (t: string) => void; onChange: () => void }) {
  const [name, setName] = useState("");

  async function add() {
    const r = await api<{ error?: string }>("/api/admin/barbers", { method: "POST", body: JSON.stringify({ name }) });
    if (!r.ok) return say(r.data.error || "Greška.");
    setName("");
    say("Frizer dodat. Podesi mu radno vrijeme gore.");
    onChange();
  }
  async function toggle(b: AdminBarber) {
    const r = await api<{ error?: string }>("/api/admin/barbers", {
      method: "POST",
      body: JSON.stringify({ id: b.id, name: b.name, active: !b.active }),
    });
    say(r.ok ? (b.active ? "Frizer je sklonjen sa sajta." : "Frizer je ponovo na sajtu.") : r.data.error || "Greška.");
    onChange();
  }

  return (
    <div className="card">
      <h3>Frizeri</h3>
      <p className="muted" style={{ marginTop: -4 }}>
        Dok je aktivan samo jedan frizer, mušterija ne vidi izbor. Kad dodaš drugog, izbor se pojavi na sajtu.
      </p>
      <div className="list">
        {barbers.map((b) => (
          <div key={b.id} className="item" style={{ alignItems: "center", opacity: b.active ? 1 : 0.6 }}>
            <div className="item-b">
              <div className="item-name">{b.name}</div>
              {!b.active && <span className="chip">sklonjen sa sajta</span>}
            </div>
            <button className="linkbtn" onClick={() => toggle(b)}>
              {b.active ? "Sakrij" : "Vrati"}
            </button>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: "end" }}>
        <label className="field" style={{ marginBottom: 0 }}>
          <span className="label">Novi frizer</span>
          <input className="input input-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ime" maxLength={40} />
        </label>
        <button className="btn btn-dark btn-sm" style={{ flex: "none" }} onClick={add} disabled={name.trim().length < 2}>
          Dodaj
        </button>
      </div>
    </div>
  );
}
