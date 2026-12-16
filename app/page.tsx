import Booking from "./Booking";

export default function Home() {
  return (
    <Booking
      siteName={process.env.NEXT_PUBLIC_SITE_NAME || "Frizeraj"}
      address={process.env.NEXT_PUBLIC_ADDRESS || "Nikšić"}
      phone={process.env.NEXT_PUBLIC_PHONE || ""}
    />
  );
}
