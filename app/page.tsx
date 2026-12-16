import { servicesForBarber } from "@/lib/booking";
import { store } from "@/lib/store";
import Booking from "./Booking";
import SiteHeader from "./SiteHeader";

export const dynamic = "force-dynamic";

export default async function Home() {
  const barbers = await store().getBarbers(false);
  // usluge i cijene su po frizeru: ono što Peja podesi u adminu odmah se vidi ovdje
  const withServices = await Promise.all(
    barbers.map(async (b) => ({ id: b.id, name: b.name, services: await servicesForBarber(b.id) })),
  );
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj";
  return (
    <>
      <SiteHeader siteName={siteName} />
      <Booking
        siteName={siteName}
        address={process.env.NEXT_PUBLIC_ADDRESS || "Nikšić"}
        phone={process.env.NEXT_PUBLIC_PHONE || ""}
        barbers={withServices}
      />
    </>
  );
}
