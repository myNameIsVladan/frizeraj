import { store } from "@/lib/store";
import Booking from "./Booking";
import SiteHeader from "./SiteHeader";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [barbers, services] = await Promise.all([store().getBarbers(false), store().getServices(false)]);
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj";
  return (
    <>
      <SiteHeader siteName={siteName} />
      <Booking
        siteName={siteName}
        address={process.env.NEXT_PUBLIC_ADDRESS || "Nikšić"}
        phone={process.env.NEXT_PUBLIC_PHONE || ""}
        barbers={barbers.map((b) => ({ id: b.id, name: b.name }))}
        services={services.map((s) => ({ id: s.id, name: s.name, price: s.price_eur }))}
      />
    </>
  );
}
