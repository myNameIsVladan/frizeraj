"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { googleCalendarUrl } from "@/lib/calendar";
import { MAPS_URL, PHONE } from "@/lib/kontakt";
import { dayLabel, dayShort } from "@/lib/format";
import { STATUS_LABEL, type CustomerStatus } from "@/lib/streaks";
import VerifyBanner from "../VerifyBanner";

type Me = { id: string; first_name: string; last_name: string; email: string; phone: string; blocked: boolean; blocked_reason: string | null; email_verified: boolean };
type Item = {
  id: string;
  day: string;
  time: string;
  startsAt: string;
  endsAt: string;
  note: string | null;
  service: string | null;
  barber: string | null;
  status: CustomerStatus;
  cancelReason: string | null;
  movedFrom: { day: string; time: string } | null;
  canCancel: boolean;
};

export default function ProfileApp({ siteName, address, phone }: { siteName: string; address: string; phone: string }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [list, setList] = useState<Item[] | null>(null);
  const [notice, setNotice] = useState(120);
  const [tab, setTab] = useState<"next" | "past">("next");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ first_name: "", last_name: "", phone: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/my/bookings", { cache: "no-store" });
    if (r.status === 401) return router.replace("/prijava?next=%2Fprofil");
    const j = await r.json();
    setList(j.bookings);
    setNotice(j.cancelNoticeMinutes);
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!j.customer) return router.replace("/prijava?next=%2Fprofil");
        setMe(j.customer);
        setForm({ first_name: j.customer.first_name, last_name: j.customer.last_name, phone: j.customer.phone });
        load();
      })
      .catch(() => setMe(null));
  }, [router, load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "Greška." });
    setMe(j.customer);
    setEdit(false);
    setMsg({ ok: true, text: "Podaci su sačuvani." });
  }

  async function cancel(b: Item) {
    if (!confirm(`Otkazati termin: ${dayLabel(b.day)} u ${b.time}?`)) return;
    const r = await fetch(`/api/my/bookings?id=${b.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? { ok: true, text: "Termin je otkazan i oslobođen. Peja je obaviješten." } : { ok: false, text: j.error || "Greška." });
    load();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  if (me === undefined || me === null) {
    return (
      <main className="wrap">
        <div className="skel" style={{ height: 160, marginTop: 24 }} />
      </main>
    );
  }

  const upcoming = (list ?? []).filter((b) => b.status === "upcoming");
  const past = (list ?? []).filter((b) => b.status !== "upcoming");
  const shown = tab === "next" ? upcoming : past;
  const noticeText = notice >= 60 ? `${notice / 60} h` : `${notice} min`;

  return (
    <main className="wrap">
      <h1 className="page-t">Moj profil</h1>

      {msg && (
        <div className={msg.ok ? "ok-msg" : "err"} role="status">
          {msg.text}
        </div>
      )}
      {!me.email_verified && (
        <VerifyBanner
          email={me.email}
          onChecked={() =>
            fetch("/api/auth/me", { cache: "no-store" })
              .then((r) => r.json())
              .then((j) => j.customer && setMe(j.customer))
          }
        />
      )}
      {me.blocked && (
        <div className="err" role="alert">
          Tvoj nalog je blokiran za zakazivanje{me.blocked_reason ? ` (${me.blocked_reason})` : ""}. Pozovi Peju{phone ? `: ${phone}` : ""}.
        </div>
      )}

      <section className="card">
        {!edit ? (
          <>
            <div className="who" style={{ margin: 0, border: 0, padding: 0, background: "none" }}>
              <div>
                <b style={{ fontSize: 18 }}>
                  {me.first_name} {me.last_name}
                </b>
                <div className="muted">{me.email}</div>
                <div className="muted">{me.phone}</div>
              </div>
              <button className="linkbtn" onClick={() => setEdit(true)}>
                Izmijeni
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={saveProfile}>
            <div className="row2">
              <label className="field">
                <span className="label">Ime</span>
                <input className="input" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} maxLength={40} />
              </label>
              <label className="field">
                <span className="label">Prezime</span>
                <input className="input" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} maxLength={40} />
              </label>
            </div>
            <label className="field">
              <span className="label">Telefon</span>
              <input className="input" type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={30} />
            </label>
            <p className="muted" style={{ marginTop: -6 }}>Mejl ({me.email}) se ne mijenja.</p>
            <div className="row">
              <button className="btn btn-sm" disabled={busy}>
                Sačuvaj
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(false)}>
                Odustani
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="step" style={{ marginTop: 22 }}>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "next"} onClick={() => setTab("next")}>
            Predstojeći ({upcoming.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === "past"} onClick={() => setTab("past")}>
            Istorija ({past.length})
          </button>
        </div>
        {tab === "past" && <p className="muted" style={{ margin: "-6px 0 12px" }}>Čuvamo termine šest mjeseci unazad.</p>}

        {!list && <div className="skel" style={{ height: 90 }} />}
        {list && shown.length === 0 && (
          <div className="empty">
            {tab === "next" ? "Nemaš zakazanih termina." : "Još nema termina u istoriji."}
            {tab === "next" && (
              <div style={{ marginTop: 12 }}>
                <Link className="btn btn-sm linkbox" href="/">
                  Zakaži termin
                </Link>
              </div>
            )}
          </div>
        )}

        <div className="list">
          {shown.map((b) => (
            <article key={b.id} className={`item hist s-${b.status}`}>
              <div className="item-t">
                {b.time}
                <small>{dayShort(b.day)}</small>
              </div>
              <div className="item-b">
                <div className="item-name">{dayLabel(b.day)}</div>
                <div className="item-meta">
                  {[b.service, b.barber].filter(Boolean).join(" · ") || "Obično šišanje"}
                </div>
                {b.note && <div className="item-meta">„{b.note}“</div>}
                <span className={`status st-${b.status}`}>{STATUS_LABEL[b.status]}</span>
                {b.status === "upcoming" && b.movedFrom && (
                  <div className="item-meta" style={{ marginTop: 6 }}>
                    <span className="chip warn">Pomjeren</span> bio je {dayShort(b.movedFrom.day)} u {b.movedFrom.time}
                  </div>
                )}
                {b.status === "cancelled_by_barber" && (
                  <div className="item-meta" style={{ marginTop: 6 }}>
                    {b.cancelReason ? `Razlog: ${b.cancelReason}. ` : ""}
                    Peja ti se javlja. Možeš i sam da zakažeš novi termin.
                  </div>
                )}
                {b.status === "upcoming" && (
                  <div className="cal-actions">
                    <a
                      href={googleCalendarUrl({
                        title: `${siteName}: ${b.service ?? "šišanje"}`,
                        startsAt: b.startsAt,
                        endsAt: b.endsAt,
                        location: address,
                        details: [b.barber ? `Frizer: ${b.barber}` : "", `Telefon: ${PHONE}`, `Lokacija: ${MAPS_URL}`].filter(Boolean).join("\n"),
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Google kalendar
                    </a>
                    <a href={`/api/my/ics?id=${b.id}`}>iPhone / Outlook</a>
                  </div>
                )}
                {b.status === "upcoming" && !b.canCancel && (
                  <div className="item-meta" style={{ marginTop: 6 }}>
                    Otkazivanje preko sajta je moguće do {noticeText} prije termina.
                    {phone && (
                      <>
                        {" "}
                        <a href={`tel:${phone.replace(/\s/g, "")}`}>Pozovi Peju</a>.
                      </>
                    )}
                  </div>
                )}
              </div>
              {b.canCancel && (
                <div className="item-act">
                  <button className="linkbtn" onClick={() => cancel(b)}>
                    Otkaži
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      <div className="stack" style={{ marginTop: 28 }}>
        <Link className="btn linkbox" href="/">
          Zakaži novi termin
        </Link>
        <button className="btn btn-ghost" onClick={logout}>
          Odjavi se
        </button>
      </div>
    </main>
  );
}
