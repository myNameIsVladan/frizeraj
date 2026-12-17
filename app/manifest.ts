import type { MetadataRoute } from "next";

// Aplikacija na početnom ekranu telefona (zakazivanje za mušterije).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Frizeraj by Peja",
    short_name: "Frizeraj",
    description: "Zakaži termin kod Peje u Nikšiću.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#2C1E19",
    theme_color: "#EFE4D0",
    lang: "sr-Latn-ME",
    icons: [
      { src: "/ikone/ikona-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/ikone/ikona-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/ikone/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
