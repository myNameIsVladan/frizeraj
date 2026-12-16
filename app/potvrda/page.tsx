import type { Metadata } from "next";
import Link from "next/link";
import { store } from "@/lib/store";
import { hashToken } from "@/lib/verify";
import SiteHeader from "../SiteHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Potvrda mejla · Frizeraj", robots: { index: false, follow: false } };

export default async function PotvrdaPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const customer = token && /^[0-9a-f]{64}$/.test(token) ? await store().verifyEmailByToken(hashToken(token)).catch(() => null) : null;

  return (
    <>
      <SiteHeader siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"} />
      <main className="wrap">
        <section className="done">
          {customer ? (
            <>
              <div className="done-ico" aria-hidden>
                ✓
              </div>
              <h2>Mejl je potvrđen</h2>
              <p className="muted">Hvala, {customer.first_name}. Sada možeš da zakažeš termin.</p>
              <div className="stack">
                <Link className="btn linkbox" href="/">
                  Zakaži termin
                </Link>
              </div>
            </>
          ) : (
            <>
              <h2>Link nije ispravan</h2>
              <p className="muted">Link za potvrdu je istekao ili je pogrešan. Prijavi se pa zatraži novi.</p>
              <div className="stack">
                <Link className="btn linkbox" href="/prijava?next=%2F">
                  Prijavi se
                </Link>
              </div>
            </>
          )}
        </section>
      </main>
    </>
  );
}
