// RUTA RÁPIDA: si ya tienes un access token de la cuenta IG de QB (de tu app de
// Meta o del Graph API Explorer), guárdalo aquí sin pasar por el flujo OAuth.
// Si no pasas igUserId, lo detecta solo desde el token.
// Protegido por ADMIN_SECRET.
//
//   curl -X POST $URL/api/brand/set-token -H "Authorization: Bearer $ADMIN" \
//     -H "Content-Type: application/json" \
//     -d '{"campaignId":1,"token":"EAAB...","igUserId":"178..."}'

import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";
import { encryptToken } from "@/lib/crypto";
import { getIgBusinessAccount } from "@/lib/instagram";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { campaignId, token, igUserId, username } = await req.json();
    if (!campaignId || !token) return NextResponse.json({ error: "faltan campaignId/token" }, { status: 400 });

    let igId = igUserId as string | undefined;
    let user = username as string | undefined;
    if (!igId) {
      const iba = await getIgBusinessAccount(token);
      if (!iba) {
        return NextResponse.json(
          { error: "No se pudo detectar la cuenta IG Business desde el token. Pasa igUserId manualmente." },
          { status: 422 },
        );
      }
      igId = iba.id;
      user = user ?? iba.username;
    }

    await db
      .update(schema.campaigns)
      .set({ brandIgUserId: igId, brandIgUsername: user ?? null, brandTokenEnc: encryptToken(token), brandTokenExpiresAt: null })
      .where(eq(schema.campaigns.id, Number(campaignId)));

    return NextResponse.json({ ok: true, igUserId: igId, username: user });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
