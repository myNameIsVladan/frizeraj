"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** Tanko zaglavlje: ime salona levo, prijava ili profil desno. */
export default function SiteHeader({ siteName }: { siteName: string }) {
  const [first, setFirst] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setFirst(j.customer?.first_name ?? null))
      .catch(() => setFirst(null));
  }, []);

  return (
    <header className="topbar">
      <Link href="/" className="topbar-brand" aria-label={`${siteName} by Peja, početna`}>
        <img className="brand-logo" src="/logo/rijec-kafena.png" alt={siteName} width={156} height={38} />
        <span className="brand-by">by Peja</span>
      </Link>
      <nav aria-label="Nalog">
        {first === undefined ? null : first ? (
          <Link href="/profil" className="pill">
            Moj profil · {first}
          </Link>
        ) : (
          <Link href="/prijava" className="pill">
            Prijava
          </Link>
        )}
      </nav>
    </header>
  );
}
