// Crear una campaña + asignar creators. Genera el link secreto del cliente.
// Protegido por ADMIN_SECRET (header Authorization: Bearer <ADMIN_SECRET>).
//
// Ejemplo (crea la campaña QB always-on):
//   curl -X POST $URL/api/admin/campaigns \
//     -H "Authorization: Bearer $ADMIN_SECRET" -H "Content-Type: application/json" \
//     -d '{"name":"QB Always-On","client":"QB","creators":["handle1","handle2"]}'

import { randomBytes } from "crypto";

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

function authed(req: NextRequest): boolean {
  const secret = process.env.ADMIN_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}

// Lista campañas con su roster (para el formulario interno de carga).
export async function GET(req: NextRequest) {
  if (!authed(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const campaigns = await db.select().from(schema.campaigns);
  const links = await db
    .select({
      campaignId: schema.campaignCreators.campaignId,
      periodMonth: schema.campaignCreators.periodMonth,
      handle: schema.creators.handle,
    })
    .from(schema.campaignCreators)
    .innerJoin(schema.creators, eq(schema.creators.id, schema.campaignCreators.creatorId));

  return NextResponse.json(
    campaigns.map((c) => {
      const roster = links.filter((l) => l.campaignId === c.id);
      const months = [...new Set(roster.map((r) => r.periodMonth).filter(Boolean))].sort().reverse();
      return {
        id: c.id,
        name: c.name,
        client: c.client,
        shareToken: c.shareToken,
        months,
        roster: roster.map((r) => ({ handle: r.handle, periodMonth: r.periodMonth })),
      };
    }),
  );
}

async function getOrCreateCreator(handle: string, platform = "instagram") {
  const found = await db
    .select()
    .from(schema.creators)
    .where(and(eq(schema.creators.handle, handle), eq(schema.creators.platform, platform)))
    .limit(1);
  if (found.length) return found[0];
  const [c] = await db.insert(schema.creators).values({ handle, platform }).returning();
  return c;
}

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { name, client, creators = [], status = "active", periodMonth, campaignId } = body as {
      name?: string;
      client?: string;
      creators?: string[];
      status?: string;
      periodMonth?: string; // "2026-06" para el roster del mes (always-on)
      campaignId?: number; // si viene, agrega roster a una campaña existente
    };

    // Reusar campaña existente (always-on) o crear una nueva.
    let campaign;
    if (campaignId) {
      [campaign] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, campaignId)).limit(1);
      if (!campaign) return NextResponse.json({ error: "campaignId no existe" }, { status: 404 });
    } else {
      if (!name) return NextResponse.json({ error: "falta 'name' (o 'campaignId')" }, { status: 400 });
      const shareToken = randomBytes(16).toString("hex");
      [campaign] = await db
        .insert(schema.campaigns)
        .values({ name, client, status, shareToken })
        .returning();
    }

    const attached: string[] = [];
    for (const handle of creators) {
      const creator = await getOrCreateCreator(handle.replace(/^@/, ""));
      await db
        .insert(schema.campaignCreators)
        .values({ campaignId: campaign.id, creatorId: creator.id, periodMonth: periodMonth ?? null })
        .onConflictDoNothing();
      attached.push(creator.handle);
    }

    const base = process.env.PUBLIC_BASE_URL || "";
    return NextResponse.json({
      campaign: { id: campaign.id, name: campaign.name, client: campaign.client },
      shareToken: campaign.shareToken,
      clientUrl: `${base}/c/${campaign.shareToken}`,
      creators: attached,
    });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
