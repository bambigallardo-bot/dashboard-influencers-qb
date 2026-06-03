// Cargar la demografía de audiencia de un creator (país, edad, género…).
// Esta es la data que Modash da por perfil; la guardamos para AGREGARLA a
// nivel campaña en gráficos combinados.
//
// Acepta dos formatos en el body JSON:
//  A) Normalizado:
//     { "handle":"x", "followers":125000,
//       "countries":[{"name":"Chile","weight":0.62}],
//       "ages":[{"code":"25-34","weight":0.41}],
//       "genders":[{"code":"FEMALE","weight":0.58}] }
//  B) Reporte crudo de Modash (campo `report` o `audience`): se normaliza solo.

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";

type Slice = { name?: string; code?: string; weight: number };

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

// Normaliza pesos en porcentaje (0..100) a fracción (0..1) si hace falta.
function norm(slices: Slice[] | undefined): Slice[] | null {
  if (!slices?.length) return null;
  const max = Math.max(...slices.map((s) => s.weight ?? 0));
  const factor = max > 1.5 ? 1 / 100 : 1; // si vienen en %, dividir
  return slices.map((s) => ({ ...s, weight: (s.weight ?? 0) * factor }));
}

// Extrae demografía desde el shape de reporte de Modash (audience.*).
function fromModash(report: any) {
  const a = report?.audience ?? report?.report?.audience ?? report;
  if (!a) return null;
  const map = (arr: any[], key: "name" | "code") =>
    (arr ?? []).map((x: any) => ({
      [key]: x.name ?? x.code ?? x.country ?? x.gender ?? x.id,
      weight: x.weight ?? x.value ?? 0,
    })) as Slice[];
  return {
    countries: map(a.geoCountries ?? a.countries, "name"),
    cities: map(a.geoCities ?? a.cities, "name"),
    ages: map(a.ages ?? a.ageRanges, "code"),
    genders: map(a.genders, "code"),
    interests: map(a.interests, "name"),
    followers: report?.profile?.followers ?? report?.followers,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rows = Array.isArray(body) ? body : [body];
    const out = [];

    for (const row of rows) {
      const handle = String(row.handle ?? "").replace(/^@/, "").trim();
      if (!handle) throw new Error("falta 'handle'");
      const creator = await getOrCreateCreator(handle, row.platform ?? "instagram");

      // ¿viene reporte de Modash o ya normalizado?
      const modash = row.report || row.audience ? fromModash(row.report ?? row) : null;
      const data = modash ?? {
        countries: norm(row.countries),
        cities: norm(row.cities),
        ages: norm(row.ages),
        genders: norm(row.genders),
        interests: norm(row.interests),
        followers: row.followers,
      };

      await db.insert(schema.audienceBreakdowns).values({
        creatorId: creator.id,
        source: modash ? "modash" : "manual",
        periodMonth: row.periodMonth ? String(row.periodMonth) : null,
        followers: data.followers ?? null,
        countries: data.countries ?? null,
        cities: data.cities ?? null,
        ages: data.ages ?? null,
        genders: data.genders ?? null,
        interests: data.interests ?? null,
        raw: row.report ?? null,
      });
      out.push({ handle, creatorId: creator.id });
    }

    return NextResponse.json({ ingested: out.length, items: out });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 400 });
  }
}
