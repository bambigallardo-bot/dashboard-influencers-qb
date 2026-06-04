// Sincroniza la cuenta IG de la marca: jala insights y los guarda en
// brand_account_stats para el mes indicado (o el actual).
// Protegido por ADMIN_SECRET. También lo puede llamar el cron.
//
//   POST $URL/api/brand/sync  { "campaignId":1, "periodMonth":"2026-06" }

import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";
import { decryptToken } from "@/lib/crypto";
import { fetchBrandInsights } from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { campaignId, periodMonth } = await req.json();
    if (!campaignId) return NextResponse.json({ error: "falta campaignId" }, { status: 400 });

    const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, Number(campaignId))).limit(1);
    if (!c) return NextResponse.json({ error: "campaña no existe" }, { status: 404 });
    if (!c.brandIgUserId || !c.brandTokenEnc) {
      return NextResponse.json({ error: "la marca no tiene cuenta IG conectada (usa /api/brand/connect o set-token)" }, { status: 400 });
    }

    const token = decryptToken(c.brandTokenEnc);

    // Rango = últimos 28 días (la API limita reach diario a ~30 días por llamada).
    const now = Math.floor(Date.now() / 1000);
    const range = { since: now - 28 * 86400, until: now };
    const ins = await fetchBrandInsights(c.brandIgUserId, token, range);

    await db.insert(schema.brandAccountStats).values({
      campaignId: c.id,
      periodMonth: periodMonth ?? null,
      username: ins.username ?? c.brandIgUsername,
      followers: ins.followers,
      reach: ins.reach,
      profileViews: ins.profileViews,
      websiteClicks: ins.websiteClicks,
      accountsEngaged: ins.accountsEngaged,
    });

    return NextResponse.json({ ok: true, insights: ins });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
