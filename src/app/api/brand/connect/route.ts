// Inicia el OAuth para conectar la cuenta IG de la MARCA (ej. QB) a una campaña.
// Uso: enviar al admin de QB a /api/brand/connect?campaignId=1
import { NextRequest, NextResponse } from "next/server";

import { authorizeUrl } from "@/lib/instagram";

export function GET(req: NextRequest) {
  const campaignId = req.nextUrl.searchParams.get("campaignId");
  if (!campaignId) return NextResponse.json({ error: "falta campaignId" }, { status: 400 });
  return NextResponse.redirect(authorizeUrl(`brand:${campaignId}`));
}
