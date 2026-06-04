// Ingesta MANUAL de métricas: lo que el creator te manda (screenshots, números)
// y tú rellenas. Acepta dos formatos:
//   - JSON: un objeto o un array de objetos
//   - CSV (Content-Type: text/csv): una fila por snapshot, con encabezados
//
// Si el creator (por handle) no existe, se crea. Cualquier métrica puede venir
// vacía: se guarda lo que haya, con source="manual".
//
// Plantilla CSV: data/plantilla_metricas_manual.csv

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";

const NUMERIC = [
  "followers", "profileViews", "likes", "comments", "shares",
  "saves", "reach", "impressions", "videoViews", "emv", "creatorCost",
  "followersGained", "followersLost", "stickerTaps", "replies",
] as const;

type Row = Record<string, string | number | null | undefined>;

async function getOrCreateCreator(handle: string, platform: string) {
  const found = await db
    .select()
    .from(schema.creators)
    .where(and(eq(schema.creators.handle, handle), eq(schema.creators.platform, platform)))
    .limit(1);
  if (found.length) return found[0];
  const [created] = await db
    .insert(schema.creators)
    .values({ handle, platform })
    .returning();
  return created;
}

async function ingestRow(row: Row) {
  const handle = String(row.handle ?? "").trim();
  if (!handle) throw new Error("falta 'handle'");
  const platform = String(row.platform ?? "instagram").trim();
  const creator = await getOrCreateCreator(handle, platform);

  // Si trae permalink, asocia/crea el post para colgarle la métrica.
  let postId: number | null = null;
  const permalink = row.permalink ? String(row.permalink) : null;
  if (permalink) {
    const postFields = {
      mediaType: row.mediaType ? String(row.mediaType) : null,
      pillar: row.pillar ? String(row.pillar) : null,
      periodMonth: row.periodMonth ? String(row.periodMonth) : null,
      postedAt: row.postedAt ? new Date(String(row.postedAt)) : null,
    };
    const [post] = await db
      .insert(schema.posts)
      .values({
        creatorId: creator.id,
        platform,
        permalink,
        externalMediaId: permalink, // sin media_id real, usamos el permalink como clave
        source: "manual",
        ...postFields,
      })
      .onConflictDoUpdate({
        target: [schema.posts.externalMediaId, schema.posts.platform],
        set: { permalink, ...postFields },
      })
      .returning();
    postId = post.id;
  }

  const values: any = {
    creatorId: creator.id,
    postId,
    source: "manual",
    periodMonth: row.periodMonth ? String(row.periodMonth) : null,
    enteredBy: row.enteredBy ? String(row.enteredBy) : null,
    engagementRate: row.engagementRate != null && row.engagementRate !== "" ? Number(row.engagementRate) : null,
  };
  if (row.snapshotAt) values.snapshotAt = new Date(String(row.snapshotAt));
  for (const k of NUMERIC) {
    const v = row[k];
    values[k] = v != null && v !== "" ? Number(v) : null;
  }

  await db.insert(schema.metricSnapshots).values(values);
  return { handle, creatorId: creator.id };
}

function parseCsv(text: string): Row[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",");
    const row: Row = {};
    headers.forEach((h, i) => (row[h] = cells[i]?.trim() ?? ""));
    return row;
  });
}

export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get("content-type") || "";
    let rows: Row[];
    if (ct.includes("text/csv")) {
      rows = parseCsv(await req.text());
    } else {
      const body = await req.json();
      rows = Array.isArray(body) ? body : [body];
    }
    const ingested = [];
    for (const row of rows) ingested.push(await ingestRow(row));
    return NextResponse.json({ ingested: ingested.length, items: ingested });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
