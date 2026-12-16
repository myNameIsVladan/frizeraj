"use client";

import { useState } from "react";

export default function Login({ demo }: { demo: boolean }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    setBusy(false);
    if (r.ok) location.reload();
    else setErr((await r.json().catch(() => ({}))).error || "Prijava nije uspjela.");
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <div className="brand" style={{ marginBottom: 18 }}>
          <span className="brand-name" style={{ fontSize: 36, textShadow: "2px 2px 0 #c4586c" }}>
            Frizeraj
          </span>
          <span className="brand-by" style={{ color: "#8a2338" }}>
            admin
          </span>
        </div>
        <label className="field" style={{ textAlign: "left" }}>
          <span className="label">Lozinka</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
          />
        </label>
        {err && <div className="err">{err}</div>}
        {demo && <p className="muted">Demo režim: lozinka je „peja“.</p>}
        <button className="btn" disabled={busy || !pw}>
          {busy ? "Prijavljujem…" : "Uđi"}
        </button>
      </form>
    </main>
  );
}
