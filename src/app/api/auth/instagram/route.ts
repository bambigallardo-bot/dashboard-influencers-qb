// Inicia el OAuth: redirige al creator a Facebook para que autorice.
// Uso: enviar al creator a /api/auth/instagram?creatorId=123
// (el creatorId viaja en `state` para asociarlo en el callback).

import { NextRequest, NextResponse } from "next/server";

import { authorizeUrl } from "@/lib/instagram";

export function GET(req: NextRequest) {
  const creatorId = req.nextUrl.searchParams.get("creatorId");
  if (!creatorId) {
    return NextResponse.json({ error: "falta creatorId" }, { status: 400 });
  }
  return NextResponse.redirect(authorizeUrl(creatorId));
}
