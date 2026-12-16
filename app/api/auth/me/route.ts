import { NextResponse } from "next/server";
import { currentCustomer, toPublic } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const c = await currentCustomer().catch(() => null);
  return NextResponse.json({ customer: c ? toPublic(c) : null }, { headers: { "Cache-Control": "no-store" } });
}
