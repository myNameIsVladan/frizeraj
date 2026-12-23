"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./adminApi";

type Cust = {
  id: string;
  name: string;
  email: string;
  phone: string;
  blocked: boolean;
  emailVerified: boolean;
  blocked_reason: string | null;
  total: number;
  cancelled: number;
  noShows: number;
  cancelStreak: number;
  noShowStreak: number;
  flagged: boolean;
};

export default function AdminCustomers({ say }: { say: (t: string) => void }) {
  const [list, setList] = useState<Cust[] | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    api<{ customers: Cust[] }>("/api/admin/customers").then((r) => r.ok && setList(r.data.customers));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? [])
      .filter((c) => !t || `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(t))
      .sort((a, b) => Number(b.blocked) - Number(a.blocked) || Number(b.flagged) - Number(a.flagged) || a.name.localeCompare(b.name));
  }, [list, q]);

  async function block(c: Cust, blocked: boolean) {
    let reason: string | null = null;
    if (blocked) {
      reason = prompt(`Blokirati nalog: ${c.name}? Ne može više da zakazuje.\nRazlog (nije obavezno):`, "");
      if (reason === null) return;
    } else if (!confirm(`Odblokirati nalog: ${c.name}?`)) return;
    const r = await api<{ error?: string }>("/api/admin/customers", {
      method: "POST",
      body: JSON.stringify({ id: c.id, blocked, reason }),
    });
    say(r.ok ? (blocked ? "Nalog je blokiran." : "Nalog je odblokiran.") : r.data.error || "Greška.");
    load();
  }

  async function remove(c: Cust) {
    if (
      !confirm(
        `Obrisati nalog: ${c.name}?\nNalog se briše zauvijek i ne može se vratiti. Termini ostaju u rasporedu, ali više nisu vezani za nalog, a mušterija se može ponovo registrovati.`,
      )
    )
      return;
    const r = await api<{ error?: string }>("/api/admin/customers", {
      method: "DELETE",
      body: JSON.stringify({ id: c.id }),
    });
    say(r.ok ? "Nalog je obrisan." : r.data.error || "Greška.");
    load();
  }

  return (
    <>
      <input className="input" type="search" placeholder="Traži po imenu, telefonu ili mejlu" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      <p className="muted" style={{ margin: "0 0 10px" }}>
        Statistika je za posljednjih šest mjeseci. Prvo idu blokirani i oni na koje treba obratiti pažnju.
      </p>
      <div className="list">
        {!list && Array.from({ length: 4 }).map((_, i) => <div key={i} className="skel" style={{ height: 70 }} />)}
        {list && shown.length === 0 && <div className="empty">{list.length === 0 ? "Još nema registrovanih mušterija." : "Nema rezultata."}</div>}
        {shown.map((c) => (
          <div key={c.id} className={`item ${c.blocked ? "s-no_show" : ""}`} style={{ flexWrap: "wrap" }}>
            <div className="item-b">
              <div className="item-name">{c.name}</div>
              <div className="item-meta">
                <a href={`tel:${c.phone.replace(/\s/g, "")}`}>{c.phone}</a> · {c.email}
              </div>
              <div className="item-meta">
                {c.total} termina · otkazao {c.cancelled}× · nije došao {c.noShows}×
              </div>
              <div className="chiprow">
                {!c.emailVerified && <span className="chip">mejl nije potvrđen</span>}
                {c.blocked && <span className="chip chip-b">blokiran{c.blocked_reason ? `: ${c.blocked_reason}` : ""}</span>}
                {c.cancelStreak >= 2 && <span className="chip warn">⚠ otkazao {c.cancelStreak}× zaredom</span>}
                {c.noShowStreak >= 1 && <span className="chip warn">⚠ nije došao {c.noShowStreak}× zaredom</span>}
              </div>
            </div>
            <div className="item-act">
              <button className="linkbtn" onClick={() => block(c, !c.blocked)}>
                {c.blocked ? "Odblokiraj" : "Blokiraj"}
              </button>
              <button className="linkbtn" onClick={() => remove(c)} style={{ color: "#e5645a" }}>
                Obriši
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
