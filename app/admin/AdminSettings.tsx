"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Thumb } from "../ServicePicker";
import { api, imageToDataUrl, type AdminService, type Schedule } from "./adminApi";

/** Opšte: spisak usluga (sa referentnim slikama) i pravila salona. */
export default function AdminSettings({ say, onMetaChange }: { say: (t: string) => void; onMetaChange: () => void }) {
  const [s, setS] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Schedule>("/api/admin/schedule").then((r) => r.ok && setS(r.data));
  }, []);
  useEffect(load, [load]);

  if (!s) return <div className="skel" style={{ height: 300 }} />;
  const set = (patch: Partial<Schedule["settings"]>) => setS({ ...s, settings: { ...s.settings, ...patch } });

  async function save() {
    if (!s) return;
    setBusy(true);
    setErr(null);
    const r = await api<{ error?: string }>("/api/admin/settings", { method: "PUT", body: JSON.stringify({ settings: s.settings }) });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Greška.");
    say("Pravila sačuvana.");
  }

  return (
    <>
      {s.demo && (
        <div className="err" style={{ background: "#fff3d6", borderColor: "#e8cf8f", color: "#5b4410" }}>
          Demo režim: podaci se čuvaju samo dok server radi. Poveži Supabase da bi se trajno čuvali.
        </div>
      )}

      <ServicesCard services={s.services} say={say} onChange={() => { load(); onMetaChange(); }} />

      <div className="card">
        <h3>Pravila</h3>
        <label className="field">
          <span className="label">Trajanje termina (opšte, frizer može imati svoje)</span>
          <select className="input" value={s.settings.slot_minutes} onChange={(e) => set({ slot_minutes: Number(e.target.value) })}>
            {[15, 20, 30, 40, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Najkasnije zakazivanje prije termina</span>
          <select className="input" value={s.settings.min_notice_minutes} onChange={(e) => set({ min_notice_minutes: Number(e.target.value) })}>
            {[0, 30, 60, 120, 180, 720, 1440].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "bez ograničenja" : m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : "dan ranije"}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Koliko dana unaprijed može da se zakaže</span>
          <select className="input" value={s.settings.horizon_days} onChange={(e) => set({ horizon_days: Number(e.target.value) })}>
            {[7, 14, 21, 30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} dana
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Mušterija može sama da otkaže do</span>
          <select className="input" value={s.settings.cancel_notice_minutes} onChange={(e) => set({ cancel_notice_minutes: Number(e.target.value) })}>
            {[0, 30, 60, 120, 180, 360, 720, 1440].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "bilo kad prije termina" : m < 60 ? `${m} min prije` : m < 1440 ? `${m / 60} h prije` : "dan prije"}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Pošalji mi upozorenje kad neko otkaže zaredom</span>
          <select className="input" value={s.settings.cancel_flag_after} onChange={(e) => set({ cancel_flag_after: Number(e.target.value) })}>
            <option value={0}>nikad</option>
            {[2, 3, 4].map((m) => (
              <option key={m} value={m}>
                {m} puta
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Pošalji mi upozorenje kad se neko ne pojavi zaredom</span>
          <select className="input" value={s.settings.noshow_flag_after} onChange={(e) => set({ noshow_flag_after: Number(e.target.value) })}>
            <option value={0}>nikad</option>
            {[1, 2, 3, 4].map((m) => (
              <option key={m} value={m}>
                {m === 1 ? "1 nedolazak" : `${m} nedolaska`}
              </option>
            ))}
          </select>
        </label>
        <p className="muted" style={{ marginTop: -4 }}>
          Upozorenje stiže na mejl i Telegram. Nalog blokiraš samo ti, ručno, u tabu Mušterije.
        </p>
        {err && <div className="err">{err}</div>}
        <button className="btn" onClick={save} disabled={busy}>
          {busy ? "Čuvam…" : "Sačuvaj pravila"}
        </button>
      </div>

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
    say("Usluga dodata. Slika i cijene po frizeru se podešavaju dalje.");
    onChange();
  }

  return (
    <div className="card">
      <h3>Usluge</h3>
      <p className="muted" style={{ marginTop: -4 }}>
        Ovo je spisak koji mušterija vidi u padajućem izboru, sa referentnom slikom frizure. Svi termini su iste dužine; cijena je opšta, a svaki frizer može imati svoju (tab Frizeri).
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
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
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
  async function upload(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const data = await imageToDataUrl(f);
      const r = await api<{ error?: string }>("/api/admin/services/image", { method: "POST", body: JSON.stringify({ id: sv.id, data }) });
      say(r.ok ? "Slika sačuvana." : r.data.error || "Greška.");
      onChange();
    } catch (e) {
      say(e instanceof Error ? e.message : "Slika se ne može učitati.");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }
  async function removeImage() {
    await api(`/api/admin/services/image?id=${sv.id}`, { method: "DELETE" });
    say("Slika uklonjena.");
    onChange();
  }

  return (
    <div className="item" style={{ flexWrap: "wrap", alignItems: "flex-start", opacity: active ? 1 : 0.65 }}>
      <div style={{ display: "grid", gap: 6, justifyItems: "center" }}>
        <Thumb s={{ id: sv.id, name: sv.name, price: sv.price_eur, imageVersion: sv.image_version, imageUrl: sv.image_url }} size={72} />
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <button className="linkbtn" onClick={() => file.current?.click()} disabled={uploading}>
          {uploading ? "Šaljem…" : sv.image_version > 0 || sv.image_url ? "Zamijeni" : "Dodaj sliku"}
        </button>
        {sv.image_version > 0 && (
          <button className="linkbtn" onClick={removeImage}>
            Ukloni
          </button>
        )}
      </div>
      <div className="item-b" style={{ minWidth: 150, display: "grid", gap: 8 }}>
        <input className="input input-sm" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Naziv usluge" />
        <div className="row">
          <input className="input input-sm" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="opšta cijena €" aria-label="Opšta cijena" />
          <label className="switch" style={{ flex: "none" }}>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span className="muted">aktivna</span>
          </label>
        </div>
        <div style={{ display: "flex", gap: 14, justifyContent: "flex-end" }}>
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
    </div>
  );
}
