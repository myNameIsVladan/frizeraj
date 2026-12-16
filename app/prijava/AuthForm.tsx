"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Samo putanje unutar sajta, da prijava ne može da odvede na tuđu adresu. */
const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

export default function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  const [mode, setMode] = useState<"register" | "login">(params.get("novi") ? "register" : "login");
  const [f, setF] = useState({ first_name: "", last_name: "", email: "", phone: "", password: "" });
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  // već prijavljen: nema šta da radi ovdje
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.customer) router.replace(next);
      })
      .catch(() => {});
  }, [router, next]);

  const hasDraft = typeof window !== "undefined" && Boolean(sessionStorage.getItem("frizeraj-nacrt"));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "login" ? { email: f.email, password: f.password } : { ...f, website: hp }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j.error || "Nije uspjelo.");
        if (j.code === "exists") setMode("login");
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setErr("Nema veze sa internetom. Pokušaj ponovo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="authbox">
      <h1 className="page-t">{mode === "register" ? "Napravi nalog" : "Prijavi se"}</h1>
      <p className="muted" style={{ margin: "-4px 0 16px" }}>
        {hasDraft
          ? "Tvoj izbor termina je sačuvan. Posle prijave se vraćaš na zakazivanje."
          : "Nalog ti služi da zakažeš termin, vidiš svoje termine i otkažeš ih."}
      </p>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>
          Već imam nalog
        </button>
        <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>
          Novi nalog
        </button>
      </div>

      {mode === "register" && (
        <div className="row2">
          <label className="field">
            <span className="label">Ime</span>
            <input className="input" value={f.first_name} onChange={set("first_name")} autoComplete="given-name" autoCapitalize="words" maxLength={40} />
          </label>
          <label className="field">
            <span className="label">Prezime</span>
            <input className="input" value={f.last_name} onChange={set("last_name")} autoComplete="family-name" autoCapitalize="words" maxLength={40} />
          </label>
        </div>
      )}
      <label className="field">
        <span className="label">Mejl</span>
        <input className="input" type="email" inputMode="email" value={f.email} onChange={set("email")} autoComplete="email" autoCapitalize="none" autoCorrect="off" maxLength={120} placeholder="ime@mejl.com" />
      </label>
      {mode === "register" && (
        <label className="field">
          <span className="label">Broj telefona</span>
          <input className="input" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" maxLength={30} placeholder="067 123 456" />
        </label>
      )}
      <label className="field">
        <span className="label">
          Lozinka {mode === "register" && <span className="muted">(najmanje 8 znakova)</span>}
        </span>
        <input
          className="input"
          type="password"
          value={f.password}
          onChange={set("password")}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
          maxLength={72}
        />
      </label>
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      <button className="btn" disabled={busy}>
        {busy ? "Samo trenutak…" : mode === "register" ? "Napravi nalog" : "Prijavi se"}
      </button>
    </form>
  );
}
