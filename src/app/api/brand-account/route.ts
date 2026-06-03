// Guarda la reportería de la cuenta propia de la marca (ej. @qb_restaurant)
// para un mes: seguidores, crecimiento, alcance, visitas, clics web.
// Se llena desde IG Insights de QB (o, a futuro, vía la Graph API de QB).
// Protegido por ADMIN_SECRET.

import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

const FIELDS = ["followers", "followerGrowth", "reach", "profileViews", "websiteClicks", "accountsEngaged"] as const;

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    if (!body.campaignId) return NextResponse.json({ error: "falta campaignId" }, { status: 400 });
    const values: any = {
      campaignId: Number(body.campaignId),
      periodMonth: body.periodMonth ? String(body.periodMonth) : null,
      username: body.username ? String(body.username) : null,
    };
    for (const f of FIELDS) values[f] = body[f] != null && body[f] !== "" ? Number(body[f]) : null;
    await db.insert(schema.brandAccountStats).values(values);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
