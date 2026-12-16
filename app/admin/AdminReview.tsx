"use client";

import { useCallback, useEffect, useState } from "react";
import { MON_FULL, addDaysLocal, dayLabel, todayLocal } from "@/lib/format";
import type { ReviewStatus, Summary } from "@/lib/summary";
import { api, euro } from "./adminApi";

type Item = {
  id: string;
  time: string;
  endTime: string;
  name: string;
  phone: string | null;
  service: string | null;
  price: number | null;
  status: ReviewStatus;
  source: "web" | "admin";
};
type RB = { id: string; name: string; active: boolean; items: Item[]; day: Summary; month: Summary };
type Review = { day: string; barbers: RB[]; total: Summary; monthTotal: Summary; monthFrom: string };

const STATUS: Record<ReviewStatus, { label: string; cls: string }> = {
  done: { label: "Došao", cls: "st-done" },
  upcoming: { label: "Predstoji", cls: "st-upcoming" },
  no_show: { label: "Nije došao", cls: "st-no_show" },
  cancelled: { label: "Otkazano", cls: "st-cancelled" },
};

const money = (n: number) => euro(n) || "0 €";

/** Pregled po danima: termini razdvojeni po frizerima, ko je došao i zarada. Završeno se podrazumijeva. */
export default function AdminReview({ say }: { say: (t: string) => void }) {
  const today = todayLocal();
  const [day, setDay] = useState(today);
  const [data, setData] = useState<Review | null>(null);

  const load = useCallback(async () => {
    const r = await api<Review>(`/api/admin/review?day=${day}`);
    if (r.ok) setData(r.data);
  }, [day]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  async function setNoShow(it: Item, noShow: boolean) {
    const r = await api<{ error?: string; flagged?: boolean }>("/api/admin/bookings", {
      method: "PATCH",
      body: JSON.stringify({ id: it.id, status: noShow ? "no_show" : "confirmed" }),
    });
    if (!r.ok) say(r.data.error || "Greška.");
    else if (r.data.flagged) say("Označeno. Nije došao više puta zaredom: poslato ti je upozorenje, blokiraš u tabu Mušterije.");
    else say(noShow ? "Označeno: nije došao. Ne ulazi u zaradu." : "Vraćeno: došao je.");
    load();
  }

  const monthName = data ? MON_FULL[Number(data.monthFrom.slice(5, 7)) - 1] : "";
  const multi = (data?.barbers.length ?? 0) > 1;

  return (
    <>
      <div className="daynav">
        <button className="navbtn" onClick={() => setDay(addDaysLocal(day, -1))} aria-label="Prethodni dan">
          ‹
        </button>
        <h2>
          {day === today ? "Danas" : day === addDaysLocal(today, -1) ? "Juče" : dayLabel(day).split(",")[0]}
          <small>{dayLabel(day)}</small>
        </h2>
        <button className="navbtn" onClick={() => setDay(addDaysLocal(day, 1))} aria-label="Sljedeći dan">
          ›
        </button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input input-sm" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Izaberi datum" />
        {day !== today && (
          <button className="btn btn-ghost btn-sm" style={{ flex: "none" }} onClick={() => setDay(today)}>
            Danas
          </button>
        )}
      </div>

      {!data && <div className="skel" style={{ height: 140 }} />}

      {data && (
        <>
          <div className="card">
            <h3>{multi ? "Ukupno za dan" : "Dan"}</h3>
            <div className="stats">
              <div>
                <b className="stat-n money">{money(data.total.revenue)}</b>
                <span>zarada</span>
              </div>
              <div>
                <b className="stat-n">{data.total.done}</b>
                <span>došlo</span>
              </div>
              <div>
                <b className="stat-n">{data.total.noShow}</b>
                <span>nije došlo</span>
              </div>
            </div>
            {(data.total.upcoming > 0 || data.total.cancelled > 0 || data.total.unpriced > 0) && (
              <p className="muted" style={{ marginBottom: 0 }}>
                {data.total.upcoming > 0 && `Još predstoji ${data.total.upcoming} (očekivano ${money(data.total.expected)}). `}
                {data.total.cancelled > 0 && `Otkazano ${data.total.cancelled}. `}
                {data.total.unpriced > 0 && `${data.total.unpriced} završenih bez cijene ne ulazi u zaradu.`}
              </p>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              {monthName}: <b>{money(data.monthTotal.revenue)}</b> · {data.monthTotal.done} završenih termina
            </p>
          </div>

          {data.barbers.length === 0 && <div className="empty">Nema frizera.</div>}
          {data.barbers.map((b) => (
            <div key={b.id} className="card">
              <h3 style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <span>{b.name}</span>
                <span className="money">{money(b.day.revenue)}</span>
              </h3>
              <p className="muted" style={{ marginTop: -4 }}>
                došlo {b.day.done}
                {b.day.noShow > 0 && ` · nije došlo ${b.day.noShow}`}
                {b.day.upcoming > 0 && ` · predstoji ${b.day.upcoming} (${money(b.day.expected)})`}
                {b.day.cancelled > 0 && ` · otkazano ${b.day.cancelled}`}
                {` · ${monthName}: ${money(b.month.revenue)}`}
              </p>
              {b.items.length === 0 ? (
                <div className="empty">Nema termina.</div>
              ) : (
                <div className="list">
                  {b.items.map((it) => (
                    <div key={it.id} className={`item ${it.status === "no_show" ? "s-no_show" : ""} ${it.status === "cancelled" ? "past" : ""}`}>
                      <div className="item-t">
                        {it.time}
                        <small>{it.endTime}</small>
                      </div>
                      <div className="item-b">
                        <div className="item-name">{it.name}</div>
                        <div className="item-meta">
                          {it.service ?? "—"}
                          {it.price !== null ? ` · ${euro(it.price)}` : ""}
                        </div>
                        <span className={`status ${STATUS[it.status].cls}`}>{STATUS[it.status].label}</span>
                      </div>
                      <div className="item-act">
                        {it.status === "done" && (
                          <button className="linkbtn" onClick={() => setNoShow(it, true)}>
                            Nije došao
                          </button>
                        )}
                        {it.status === "no_show" && (
                          <button className="linkbtn" onClick={() => setNoShow(it, false)}>
                            Poništi
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <p className="muted">Termin se računa kao završen čim prođe. Ako se neko nije pojavio, označi „Nije došao“ i on ispada iz zarade.</p>
        </>
      )}
    </>
  );
}
