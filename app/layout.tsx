import type { Metadata, Viewport } from "next";
import { Lobster, Playfair_Display, Playfair_Display_SC } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({ subsets: ["latin", "latin-ext"], variable: "--f-serif", display: "swap" });
const playfairSc = Playfair_Display_SC({
  subsets: ["latin", "latin-ext"],
  weight: ["700", "900"],
  variable: "--f-sc",
  display: "swap",
});
const lobster = Lobster({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--f-script", display: "swap" });

const site = process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj";

export const metadata: Metadata = {
  applicationName: site,
  appleWebApp: { capable: true, title: site, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  title: `${site} · zakaži termin`,
  description: `Zakaži šišanje kod ${site} by Peja u Nikšiću za par sekundi, sa telefona.`,
  openGraph: { title: `${site} · zakaži termin`, description: "Izaberi dan i vrijeme, upiši ime i broj. Gotovo." },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#EFE4D0",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sr-Latn-ME" className={`${playfair.variable} ${playfairSc.variable} ${lobster.variable}`}>
      <body>{children}</body>
    </html>
  );
}
