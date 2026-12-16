import type { Metadata } from "next";
import { Suspense } from "react";
import SiteHeader from "../SiteHeader";
import AuthForm from "./AuthForm";

export const metadata: Metadata = { title: "Prijava · Frizeraj" };

export default function PrijavaPage() {
  return (
    <>
      <SiteHeader siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"} />
      <main className="wrap">
        <Suspense>
          <AuthForm />
        </Suspense>
      </main>
    </>
  );
}
