import { NextResponse, type NextRequest } from "next/server";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Javna referentna slika usluge. Adresa nosi ?v=verzija, pa se kešira "zauvijek". */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  const data = await store().getServiceImage(id);
  const m = data?.match(/^data:(image\/(?:jpeg|webp));base64,(.+)$/);
  if (!m) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
