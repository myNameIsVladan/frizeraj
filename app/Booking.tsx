"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { googleCalendarUrl } from "@/lib/calendar";
import { MAPS_URL, PHONE } from "@/lib/kontakt";
import { MON, WD_SHORT, dayLabel, dayParts, dayShort } from "@/lib/format";
import Dropdown, { Avatar, barberImageSrc } from "./Dropdown";
import VerifyBanner from "./VerifyBanner";
import ServicePicker, { type PickerService } from "./ServicePicker";

type Barber = { id: string; name: string; imageVersion: number; services: PickerService[] };
type Day = { day: string; weekday: number; open: boolean; free: number };
type Slot = { time: string; status: "free" | "taken" };
type Me = { id: string; first_name: string; last_name: string; email: string; blocked: boolean; email_verified: boolean } | null | undefined;
type Done = { id: string; day: string; time: string; startsAt: string; endsAt: string; service: string | null; barber: string | null };

const DRAFT = "frizeraj-nacrt";

export default function Booking(props: {
  siteName: string;
  address: string;
  phone: string;
  mapsUrl?: string;
  barbers: Barber[];
}) {
  const { siteName, address, phone, mapsUrl, barbers } = props;
  const router = useRouter();

  const [me, setMe] = useState<Me>(undefined); // undefined = učitava se
  const [barberId, setBarberId] = useState(barbers[0]?.id ?? "");
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [hp, setHp] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const restored = useRef<{ day?: string; time?: string } | null>(null);

  const barber = barbers.find((b) => b.id === barberId) ?? null;
  const services = barber?.services ?? [];

  // nacrt sačuvan prije odlaska na prijavu
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT);
      if (!raw) return;
      sessionStorage.removeItem(DRAFT);
      const d = JSON.parse(raw);
      if (d.barberId && barbers.some((b) => b.id === d.barberId)) setBarberId(d.barberId);
      const bb = barbers.find((b) => b.id === d.barberId);
      if (d.serviceId && bb?.services.some((s) => s.id === d.serviceId)) setServiceId(d.serviceId);
      if (typeof d.note === "string") setNote(d.note);
      restored.current = { day: d.day, time: d.time };
    } catch {}
  }, [barbers]);

  // drugi frizer može imati drugačiji spisak usluga
  useEffect(() => {
    if (serviceId && !services.some((s) => s.id === serviceId)) setServiceId(null);
  }, [services, serviceId]);

  const refreshMe = useCallback(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setMe(j.customer ?? null))
      .catch(() => setMe(null));
  }, []);
  useEffect(() => {
    refreshMe();
    // mušterija potvrdi mejl u drugoj aplikaciji pa se vrati na sajt
    window.addEventListener("focus", refreshMe);
    return () => window.removeEventListener("focus", refreshMe);
  }, [refreshMe]);

  const loadDays = useCallback(async () => {
    if (!barberId) return [] as Day[];
    const r = await fetch(`/api/availability?barber=${barberId}`, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    setDays(j.days);
    return j.days as Day[];
  }, [barberId]);

  // promjena frizera: učitaj njegove dane
  useEffect(() => {
    setDays(null);
    setSlots(null);
    setTime(null);
    loadDays()
      .then((list) => {
        const want = restored.current?.day;
        const pick = list.find((d) => d.day === want && d.open && d.free > 0) ?? list.find((d) => d.open && d.free > 0);
        setDay(pick ? pick.day : null);
      })
      .catch(() => setErr("Kalendar se nije učitao. Osvježi stranicu."));
  }, [loadDays]);

  const loadSlots = useCallback(
    async (d: string) => {
      setSlots(null);
      const r = await fetch(`/api/slots?day=${d}&barber=${barberId}`, { cache: "no-store" });
      const j = await r.json();
      const list: Slot[] = r.ok ? j.slots : [];
      setSlots(list);
      return list;
    },
    [barberId],
  );

  useEffect(() => {
    if (!day) return;
    setTime(null);
    loadSlots(day).then((list) => {
      const want = restored.current;
      if (want?.day === day && want.time && list.some((s) => s.time === want.time && s.status === "free")) {
        setTime(want.time);
      }
      restored.current = null;
    });
  }, [day, loadSlots]);

  const svc = services.find((s) => s.id === serviceId) ?? null;
  const needService = services.length > 0;
  const ready = Boolean(day && time && (!needService || serviceId));

  async function submit() {
    if (!day || !time) return;
    setErr(null);
    if (needService && !serviceId) return setErr("Izaberi uslugu.");

    if (!me) {
      // nije prijavljen: sačuvaj izbor, pa na prijavu ili pravljenje naloga
      try {
        sessionStorage.setItem(DRAFT, JSON.stringify({ barberId, serviceId, day, time, note }));
      } catch {}
      router.push("/prijava?next=%2F");
      return;
    }
    if (me.blocked) return setErr("Tvoj nalog je blokiran za zakazivanje. Pozovi Peju.");
    if (!me.email_verified) return setErr("Potvrdi mejl da bi mogao da zakažeš.");

    setSending(true);
    try {
      const r = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, time, barberId, serviceId, note, website: hp }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error || "Zakazivanje nije uspjelo.");
        if (r.status === 401) setMe(null);
        if (r.status === 409) {
          await loadSlots(day);
          loadDays().catch(() => {});
        }
        return;
      }
      setDone({ id: j.id, day, time, startsAt: j.startsAt, endsAt: j.endsAt, service: svc?.name ?? null, barber: barber?.name ?? null });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErr("Nema veze sa internetom. Pokušaj ponovo.");
    } finally {
      setSending(false);
    }
  }

  function again() {
    setDone(null);
    setTime(null);
    setNote("");
    loadDays().catch(() => {});
    if (day) loadSlots(day);
  }

  let n = 0;
  const num = () => ++n;
  const free = slots?.filter((s) => s.status === "free").length ?? 0;

  if (done) {
    const gUrl = googleCalendarUrl({
      title: `${siteName}: ${done.service ?? "šišanje"}`,
      startsAt: done.startsAt,
      endsAt: done.endsAt,
      location: address,
      details: [done.barber ? `Frizer: ${done.barber}` : "", `Telefon: ${PHONE}`, `Lokacija: ${MAPS_URL}`].filter(Boolean).join("\n"),
    });
    return (
      <main className="wrap">
        <section className="done" aria-live="polite">
          <div className="done-ico" aria-hidden>
            ✓
          </div>
          <h2>Vidimo se!</h2>
          <p className="muted">Termin je zakazan. Peja je dobio obavještenje.</p>
          <div className="ticket">
            <div className="ticket-row">
              <span>Dan</span>
              <b>{dayLabel(done.day)}</b>
            </div>
            <div className="ticket-row">
              <span>Vrijeme</span>
              <b>{done.time}</b>
            </div>
            {done.service && (
              <div className="ticket-row">
                <span>Usluga</span>
                <b>{done.service}</b>
              </div>
            )}
            {done.barber && (
              <div className="ticket-row">
                <span>Frizer</span>
                <b>{done.barber}</b>
              </div>
            )}
            <div className="ticket-row">
              <span>Gdje</span>
              <b>
                {mapsUrl ? (
                  <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
                    {address} · mapa
                  </a>
                ) : (
                  address
                )}
              </b>
            </div>
            {phone && (
              <div className="ticket-row">
                <span>Telefon</span>
                <b>
                  <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>
                </b>
              </div>
            )}
          </div>
          <div className="stack">
            <p className="muted" style={{ margin: 0 }}>Podsjetnik za šišanje:</p>
            <a className="btn btn-dark linkbox" href={gUrl} target="_blank" rel="noopener noreferrer">
              Dodaj u Google kalendar
            </a>
            <a className="btn btn-ghost linkbox" href={`/api/my/ics?id=${done.id}`}>
              Preuzmi za iPhone / Outlook (.ics)
            </a>
            <Link className="linkbtn" href="/profil" style={{ textAlign: "center" }}>
              Moji termini
            </Link>
            <button className="linkbtn" onClick={again}>
              Zakaži još jedan termin
            </button>
            {phone && (
              <a className="linkbtn" href={`tel:${phone.replace(/[^\d+]/g, "")}`} style={{ textAlign: "center", textDecoration: "none" }}>
                Ne možeš doći? Pozovi
              </a>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <>
      <main className="wrap">
        <h1 className="page-t">Zakaži termin</h1>

        {barbers.length > 0 && (
          <section className="step" aria-labelledby="s-barber">
            <div className="step-h">
              <span className="step-n">{num()}</span>
              <h2 className="step-t" id="s-barber">
                Ko te šiša
              </h2>
            </div>
            <Dropdown
              label="Frizer"
              placeholder="Izaberi frizera"
              value={barberId}
              onChange={setBarberId}
              items={barbers.map((b) => ({ id: b.id, label: b.name, thumb: (size) => <Avatar name={b.name} size={size} src={barberImageSrc(b)} /> }))}
            />
          </section>
        )}

        {needService && (
          <section className="step" aria-labelledby="s-svc">
            <div className="step-h">
              <span className="step-n">{num()}</span>
              <h2 className="step-t" id="s-svc">
                Šta radimo
              </h2>
            </div>
            <ServicePicker services={services} value={serviceId} onChange={setServiceId} />
          </section>
        )}

        <section className="step" aria-labelledby="s-day">
          <div className="step-h">
            <span className="step-n">{num()}</span>
            <h2 className="step-t" id="s-day">
              Izaberi dan
            </h2>
          </div>
          <div className="days" role="group" aria-label="Dani">
            {!days &&
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skel" style={{ width: 64, height: 84, flex: "none" }} />
              ))}
            {days?.map((d) => {
              const p = dayParts(d.day);
              const off = !d.open || d.free === 0;
              return (
                <button
                  key={d.day}
                  className="day"
                  aria-pressed={d.day === day}
                  disabled={off}
                  onClick={() => setDay(d.day)}
                  aria-label={`${dayLabel(d.day)}${!d.open ? ", ne radi" : d.free === 0 ? ", popunjeno" : `, ${d.free} slobodnih`}`}
                >
                  <span className="day-wd">{WD_SHORT[p.wd]}</span>
                  <span className="day-d">{p.d}</span>
                  <span className="day-m">{!d.open ? "ne radi" : d.free === 0 ? "puno" : MON[p.m - 1]}</span>
                  <span className="day-dot" />
                </button>
              );
            })}
          </div>
        </section>

        <section className="step" aria-labelledby="s-time">
          <div className="step-h">
            <span className="step-n">{num()}</span>
            <h2 className="step-t" id="s-time">
              Izaberi vrijeme
            </h2>
          </div>
          {day && <p className="muted" style={{ margin: "-6px 0 12px" }}>{dayLabel(day)}{slots ? ` · ${free} slobodnih` : ""}</p>}
          {!day && days && <div className="empty">Trenutno nema slobodnih termina. Javi se porukom ili pozivom.</div>}
          {day && !slots && (
            <div className="times">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="skel" />
              ))}
            </div>
          )}
          {slots && slots.length === 0 && <div className="empty">Za ovaj dan nema više termina.</div>}
          {slots && slots.length > 0 && (
            <div className="times" role="group" aria-label="Termini">
              {slots.map((s) => (
                <button
                  key={s.time}
                  className="time"
                  disabled={s.status !== "free"}
                  aria-pressed={s.time === time}
                  onClick={() => {
                    setTime(s.time);
                    setErr(null);
                  }}
                  aria-label={`${s.time}${s.status !== "free" ? ", zauzeto" : ""}`}
                >
                  {s.time}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="step" aria-labelledby="s-note">
          <div className="step-h">
            <span className="step-n">{num()}</span>
            <h2 className="step-t" id="s-note">
              Napomena <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>(nije obavezno)</span>
            </h2>
          </div>
          <textarea
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="npr. skin fade, brada na 3"
            maxLength={300}
            rows={2}
            aria-labelledby="s-note"
          />
          <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
          {me && !me.email_verified && !me.blocked && <VerifyBanner email={me.email} onChecked={refreshMe} />}
          {me?.blocked && <div className="err" role="alert">Tvoj nalog je blokiran za zakazivanje. Pozovi Peju{phone ? `: ${phone}` : ""}.</div>}
          {err && (
            <div className="err" role="alert">
              {err}
            </div>
          )}
        </section>

        <footer className="foot">
          <div className="foot-btns">
            {phone && (
              <a className="foot-btn" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                <span aria-hidden>✆</span> {phone}
              </a>
            )}
            {mapsUrl && (
              <a className="foot-btn" href={mapsUrl} target="_blank" rel="noopener noreferrer">
                <span aria-hidden>⌖</span> Lokacija
              </a>
            )}
          </div>
          <div className="foot-addr">{address}</div>
        </footer>
      </main>

      <div className="bar">
        <div className="bar-in">
          <p className="bar-hint">
            {ready && day
              ? `${dayShort(day)} u ${time}${svc ? ` · ${svc.name}` : ""}${barber ? ` · ${barber.name}` : ""}`
              : needService && !serviceId
                ? "Izaberi uslugu, dan i vrijeme"
                : "Izaberi dan i vrijeme"}
          </p>
          <button className="btn" disabled={!ready || sending || me === undefined || Boolean(me && !me.email_verified)} onClick={submit}>
            {sending ? "Zakazujem…" : !ready ? "Zakaži termin" : me ? `Zakaži ${time}` : "Nastavi: prijava ili nalog"}
          </button>
        </div>
      </div>
    </>
  );
}
