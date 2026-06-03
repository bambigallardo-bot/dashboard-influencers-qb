// Callback del OAuth: Facebook nos devuelve `code` + `state` (= creatorId).
// Cambiamos code -> token corto -> token largo, ubicamos la cuenta IG Business,
// y guardamos el token CIFRADO en ig_accounts.

import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";
import { encryptToken } from "@/lib/crypto";
import {
  exchangeCodeForToken,
  getIgBusinessAccount,
  getLongLivedToken,
} from "@/lib/instagram";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const creatorId = Number(req.nextUrl.searchParams.get("state"));
  if (!code || !creatorId) {
    return NextResponse.json({ error: "faltan code/state" }, { status: 400 });
  }

  try {
    const short = await exchangeCodeForToken(code);
    const long = await getLongLivedToken(short.access_token);
    const iba = await getIgBusinessAccount(long.access_token);
    if (!iba) {
      return NextResponse.json(
        { error: "No se encontró cuenta IG Business vinculada. El creator debe tener cuenta Business/Creator conectada a una página de Facebook." },
        { status: 422 },
      );
    }

    const expiresAt = long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null;
    const enc = encryptToken(long.access_token);

    await db
      .insert(schema.igAccounts)
      .values({
        creatorId,
        igUserId: iba.id,
        username: iba.username,
        accessTokenEnc: enc,
        tokenExpiresAt: expiresAt,
        status: "connected",
        connectedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.igAccounts.creatorId,
        set: {
          igUserId: iba.id,
          username: iba.username,
          accessTokenEnc: enc,
          tokenExpiresAt: expiresAt,
          status: "connected",
          connectedAt: new Date(),
        },
      });

    // Guarda el username en el creator si está vacío.
    await db
      .update(schema.creators)
      .set({ handle: iba.username })
      .where(eq(schema.creators.id, creatorId));

    return new NextResponse(
      `<html lang="es"><body style="font-family:system-ui;padding:40px">
       <h2>✅ Cuenta @${iba.username} conectada</h2>
       <p>Ya puedes cerrar esta ventana. Las métricas empezarán a actualizarse solas.</p>
       </body></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 500 });
  }
}
