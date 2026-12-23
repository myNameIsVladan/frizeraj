"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WD_FULL } from "@/lib/format";
import AdminDays from "./AdminDays";
import WindowsEditor from "./WindowsEditor";
import { Avatar, barberImageSrc } from "../Dropdown";
import { api, euro, imageToDataUrl, type AdminService, type BarberServiceRow, type ContactEntry, type Schedule, type Weekly } from "./adminApi";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

const AUTO_OPTIONS: [number, string][] = [
  [0, "Ništa: dane otvaram sam"],
  [1, "Samo danas"],
  [2, "Danas i sjutra"],
  [3, "Naredna 3 dana"],
  [7, "Naredna sedmica (7 dana)"],
  [14, "Naredne 2 sedmice"],
  [30, "Naredni mjesec (30 dana)"],
  [60, "Naredna 2 mjeseca"],
];

/** Sve što se podešava po frizeru: osnovno, otvaranje dana, usluge i cijene, redovno radno vrijeme. */
export default function AdminBarbers(props: {
  barberId: string;
  setBarberId: (id: string) => void;
  say: (t: string) => void;
  onMetaChange: () => void;
  onContact: (title: string, people: ContactEntry[]) => void;
}) {
  const { barberId, setBarberId, say, onMetaChange, onContact } = props;
  const [s, setS] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [rev, setRev] = useState(0);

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

  async function saveBarber(patch: { name?: string; active?: boolean; slot_minutes?: number | null; auto_days_ahead?: number }) {
    if (!barber) return;
    const r = await api<{ error?: string }>("/api/admin/barbers", {
      method: "POST",
      body: JSON.stringify({ id: barber.id, name: barber.name, ...patch }),
    });
    say(r.ok ? "Sačuvano." : r.data.error || "Greška.");
    load();
    setRev((x) => x + 1);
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
    say("Redovno radno vrijeme sačuvano.");
    setRev((x) => x + 1);
  }

  return (
    <>
      <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Frizer">
        {s.barbers.map((b) => (
          <button key={b.id} className="chip-btn barber-chip" aria-pressed={b.id === barberId} onClick={() => setBarberId(b.id)} style={{ opacity: b.active ? 1 : 0.6 }}>
            <Avatar name={b.name} size={32} src={barberImageSrc({ id: b.id, imageVersion: b.image_version })} />
            {b.name}
            {!b.active && <small>sakriven</small>}
          </button>
        ))}
      </div>

      {barber && (
        <AdminDays
          key={`${barberId}-${rev}`}
          barberId={barberId}
          barberName={barber.name}
          weekly={s.weekly}
          say={say}
          onChanged={onMetaChange}
          onContact={(title, people) => onContact(title, people)}
        />
      )}

      {barber && (
        <BarberBasics
          key={`${barber.id}-${barber.auto_days_ahead}-${barber.slot_minutes}-${barber.active}`}
          id={barber.id}
          imageVersion={barber.image_version}
          say={say}
          onImageChanged={() => {
            load();
            onMetaChange();
          }}
          name={barber.name}
          active={barber.active}
          slot={barber.slot_minutes}
          auto={barber.auto_days_ahead}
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
        <h3>Redovno radno vrijeme{barber ? `: ${barber.name}` : ""}</h3>
        <p className="muted" style={{ marginTop: -4 }}>
          Ovo je šablon: po njemu se dani otvaraju sami (koliko unaprijed, podešava se gore) i iz njega se prepisuju periodi kad ručno otvaraš dane. Svaki dan može imati više perioda.
        </p>
        {ORDER.map((wd) => {
          const w = s.weekly.find((x) => x.weekday === wd)!;
          return (
            <div key={wd} className="week-row">
              <label className="switch">
                <input type="checkbox" checked={w.is_open} onChange={(e) => setW(wd, { is_open: e.target.checked, windows: e.target.checked && w.windows.length === 0 ? [{ start: "09:00", end: "17:00" }] : w.windows })} />
                <b style={{ textTransform: "capitalize" }}>{WD_FULL[wd]}</b>
              </label>
              {w.is_open ? <WindowsEditor value={w.windows} onChange={(windows) => setW(wd, { windows })} presets={false} /> : <span className="muted">ne radi</span>}
            </div>
          );
        })}
        {err && <div className="err">{err}</div>}
        <button className="btn" style={{ marginTop: 10 }} onClick={saveWeekly} disabled={busy}>
          {busy ? "Čuvam…" : "Sačuvaj redovno radno vrijeme"}
        </button>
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
          Novi frizer odmah dobija početno radno vrijeme i sve usluge; sve podešavaš gore. Mušterije ga vide čim ga dodaš.
        </p>
      </div>
    </>
  );
}

/* ---------------- osnovno o frizeru ---------------- */

function BarberBasics(props: {
  id: string;
  imageVersion: number;
  say: (t: string) => void;
  onImageChanged: () => void;
  name: string;
  active: boolean;
  slot: number | null;
  auto: number;
  globalSlot: number;
  onSave: (p: { name?: string; active?: boolean; slot_minutes?: number | null; auto_days_ahead?: number }) => void;
}) {
  const [name, setName] = useState(props.name);
  const [slot, setSlot] = useState<string>(props.slot === null ? "" : String(props.slot));
  const [auto, setAuto] = useState(String(props.auto));
  const dirty = name.trim() !== props.name || slot !== (props.slot === null ? "" : String(props.slot)) || auto !== String(props.auto);
  const autoOptions = AUTO_OPTIONS.some(([v]) => v === props.auto) ? AUTO_OPTIONS : [...AUTO_OPTIONS, [props.auto, `${props.auto} dana`] as [number, string]];

  return (
    <div className="card">
      <h3>Osnovno</h3>
      <BarberPhoto id={props.id} name={props.name} imageVersion={props.imageVersion} say={props.say} onChanged={props.onImageChanged} />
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
      <label className="field">
        <span className="label">Dani se sami otvaraju po redovnom rasporedu</span>
        <select className="input" value={auto} onChange={(e) => setAuto(e.target.value)}>
          {autoOptions.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p className="muted" style={{ marginTop: -6 }}>
        Dane van tog raspona mušterije ne vide dok ih ne otvoriš u kalendaru iznad. Dan koji si sam podesio uvijek važi.
      </p>
      <label className="switch" style={{ marginBottom: 10 }}>
        <input type="checkbox" checked={props.active} onChange={(e) => props.onSave({ active: e.target.checked })} />
        <span>Prikaži na sajtu (mušterije ga mogu izabrati)</span>
      </label>
      {dirty && (
        <button
          className="btn btn-sm"
          style={{ width: "100%" }}
          onClick={() => props.onSave({ name: name.trim(), slot_minutes: slot === "" ? null : Number(slot), auto_days_ahead: Number(auto) })}
        >
          Sačuvaj
        </button>
      )}
    </div>
  );
}

/* ---------------- slika frizera ---------------- */

function BarberPhoto(props: { id: string; name: string; imageVersion: number; say: (t: string) => void; onChanged: () => void }) {
  const { id, name, imageVersion, say, onChanged } = props;
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const has = imageVersion > 0;

  async function upload(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const data = await imageToDataUrl(f);
      const r = await api<{ error?: string }>("/api/admin/barbers/image", { method: "POST", body: JSON.stringify({ id, data }) });
      say(r.ok ? "Slika sačuvana. Vidi se na sajtu." : r.data.error || "Greška.");
      onChanged();
    } catch (e) {
      say(e instanceof Error ? e.message : "Slika se ne može učitati.");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }
  async function remove() {
    if (!confirm("Ukloniti sliku frizera?")) return;
    const r = await api<{ error?: string }>(`/api/admin/barbers/image?id=${id}`, { method: "DELETE" });
    say(r.ok ? "Slika uklonjena." : r.data.error || "Greška.");
    onChanged();
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
      <Avatar name={name} size={72} src={barberImageSrc({ id, imageVersion })} />
      <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <button className="linkbtn" onClick={() => file.current?.click()} disabled={uploading}>
          {uploading ? "Šaljem…" : has ? "Zamijeni sliku" : "Dodaj sliku"}
        </button>
        {has && (
          <button className="linkbtn" onClick={remove}>
            Ukloni sliku
          </button>
        )}
        <span className="muted" style={{ fontSize: 13 }}>Prikazuje se mušterijama kod izbora frizera.</span>
      </div>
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
