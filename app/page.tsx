import { servicesForBarber } from "@/lib/booking";
import { store } from "@/lib/store";
import Booking from "./Booking";
import { ADDRESS, MAPS_URL, PHONE } from "@/lib/kontakt";
import SiteHeader from "./SiteHeader";

export const dynamic = "force-dynamic";

export default async function Home() {
  const barbers = await store().getBarbers(false);
  // usluge i cijene su po frizeru: ono što Peja podesi u adminu odmah se vidi ovdje
  const withServices = await Promise.all(
    barbers.map(async (b) => ({ id: b.id, name: b.name, imageVersion: b.image_version, services: await servicesForBarber(b.id) })),
  );
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj";
  return (
    <>
      <SiteHeader siteName={siteName} />
      <Booking
        siteName={siteName}
        address={ADDRESS}
        phone={PHONE}
        mapsUrl={MAPS_URL}
        barbers={withServices}
      />
    </>
  );
}
