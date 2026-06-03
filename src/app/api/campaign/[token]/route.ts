// Datos de una campaña por su link secreto. Lo consume la vista del cliente
// para refrescar los números cada minuto (sin recargar la página).

import { NextRequest, NextResponse } from "next/server";

import { getCampaignByToken } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const month = req.nextUrl.searchParams.get("month");
  const data = await getCampaignByToken(token, month);
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(data);
}
