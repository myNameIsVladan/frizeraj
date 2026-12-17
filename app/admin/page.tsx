import type { Metadata } from "next";
import { isAdmin } from "@/lib/auth";
import { isDemo } from "@/lib/config";
import AdminApp from "./AdminApp";
import Login from "./Login";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Frizeraj · admin",
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  applicationName: "Frizeraj admin",
  appleWebApp: { capable: true, title: "Frizeraj admin", statusBarStyle: "black-translucent" },
  icons: { icon: "/ikone/ikona-192.png", apple: "/ikone/apple-180.png" },
};

export default async function AdminPage() {
  if (!(await isAdmin())) return <Login demo={isDemo} />;
  return <AdminApp siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"} />;
}
