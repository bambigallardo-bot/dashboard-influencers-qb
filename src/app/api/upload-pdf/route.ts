// Sube uno o varios PDF de reporte de Modash, extrae TODO (demografía, intereses,
// marcas, idiomas, ciudades + seguidores/ER/avg likes) y lo guarda por creator.
// El equipo solo arrastra los PDFs -> no transcribe a mano.
//
// multipart/form-data: files[] (PDFs), periodMonth ("2026-06"), campaignId (opcional).
// Protegido por ADMIN_SECRET (Bearer).

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";

import { db, schema } from "@/db";
import { parseModashReport } from "@/lib/modash-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function getOrCreateCreator(handle: string, name: string | null) {
  const found = await db
    .select()
    .from(schema.creators)
    .where(and(eq(schema.creators.handle, handle), eq(schema.creators.platform, "instagram")))
    .limit(1);
  if (found.length) {
    if (name && !found[0].name) {
      await db.update(schema.creators).set({ name }).where(eq(schema.creators.id, found[0].id));
    }
    return found[0];
  }
  const [c] = await db.insert(schema.creators).values({ handle, platform: "instagram", name }).returning();
  return c;
}

export async function POST(req: NextRequest) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const periodMonth = (form.get("periodMonth") as string) || null;
    const campaignId = form.get("campaignId") ? Number(form.get("campaignId")) : null;
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    if (!files.length) return NextResponse.json({ error: "no se recibieron PDFs" }, { status: 400 });

    const results: { file: string; handle: string | null; ok: boolean; detail?: string }[] = [];

    for (const file of files) {
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const pdf = await getDocumentProxy(buf);
        const { text } = await extractText(pdf, { mergePages: true });
        const r = parseModashReport(Array.isArray(text) ? text.join("\n") : text);

        if (!r.handle) {
          results.push({ file: file.name, handle: null, ok: false, detail: "no se detectó @handle" });
          continue;
        }
        const creator = await getOrCreateCreator(r.handle, r.name);

        // Asocia al roster del mes si vino campaignId
        if (campaignId) {
          await db
            .insert(schema.campaignCreators)
            .values({ campaignId, creatorId: creator.id, periodMonth })
            .onConflictDoNothing();
        }

        await db.insert(schema.audienceBreakdowns).values({
          creatorId: creator.id,
          source: "modash",
          periodMonth,
          followers: r.followers,
          countries: r.countries,
          cities: r.cities,
          ages: r.ages,
          genders: r.genders,
          interests: r.interests,
          languages: r.languages,
          brands: r.brands,
          engagementRate: r.engagementRate,
          avgLikes: r.avgLikes,
        });

        results.push({
          file: file.name,
          handle: r.handle,
          ok: true,
          detail: `${r.countries.length} países, ${r.ages.length} edades, ${r.interests.length} intereses`,
        });
      } catch (e: any) {
        results.push({ file: file.name, handle: null, ok: false, detail: String(e?.message ?? e) });
      }
    }

    return NextResponse.json({ processed: results.length, results });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
