"use client";

import { useState } from "react";

/** Obavještenje da mejl nije potvrđen, sa dugmetom za ponovno slanje linka. */
export default function VerifyBanner({ email, onChecked }: { email: string; onChecked?: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);

  async function resend() {
    setState("sending");
    setErr(null);
    const r = await fetch("/api/auth/resend", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setErr(j.error || "Greška.");
      setState("idle");
      return;
    }
    if (j.already) onChecked?.();
    setState("sent");
  }

  return (
    <div className="verify" role="status">
      <b>Potvrdi mejl da bi mogao da zakažeš.</b>
      <p>
        Poslali smo link na <b>{email}</b>. Otvori ga (provjeri i spam), pa se vrati ovdje.
      </p>
      {err && <div className="err" style={{ margin: "8px 0" }}>{err}</div>}
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={resend} disabled={state === "sending" || state === "sent"}>
          {state === "sent" ? "Poslato ponovo" : state === "sending" ? "Šaljem…" : "Pošalji link ponovo"}
        </button>
        {onChecked && (
          <button type="button" className="btn btn-sm" onClick={onChecked}>
            Potvrdio sam
          </button>
        )}
      </div>
    </div>
  );
}
