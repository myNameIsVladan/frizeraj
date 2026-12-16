import type { Metadata } from "next";
import SiteHeader from "../SiteHeader";
import ProfileApp from "./ProfileApp";

export const metadata: Metadata = { title: "Moj profil · Frizeraj", robots: { index: false, follow: false } };

export default function ProfilPage() {
  return (
    <>
      <SiteHeader siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"} />
      <ProfileApp
        siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"}
        address={process.env.NEXT_PUBLIC_ADDRESS || "Nikšić"}
        phone={process.env.NEXT_PUBLIC_PHONE || ""}
      />
    </>
  );
}
