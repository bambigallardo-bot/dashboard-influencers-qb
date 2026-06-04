// Guarda las conclusiones / resumen ejecutivo de una campaña y mes.
// Protegido por ADMIN_SECRET.
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { campaignId, periodMonth, conclusions } = await req.json();
    if (!campaignId) return NextResponse.json({ error: "falta campaignId" }, { status: 400 });
    await db.insert(schema.campaignSummaries).values({
      campaignId: Number(campaignId),
      periodMonth: periodMonth ? String(periodMonth) : null,
      conclusions: conclusions ? String(conclusions) : null,
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
