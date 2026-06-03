// Vercel Cron pega aquí cada 15 min (ver vercel.json) y refresca las métricas
// de las cuentas conectadas vía OAuth. Guarda un snapshot nuevo por ciclo ->
// así se construye la serie de tiempo del dashboard.
//
// Seguridad: Vercel manda el header `Authorization: Bearer <CRON_SECRET>`.
// Realidad: reach/impressions los actualiza Meta ~cada hora; correr cada 15 min
// igual mantiene likes/comments frescos sin reventar el rate limit.

import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, schema } from "@/db";
import { decryptToken } from "@/lib/crypto";
import {
  fetchAccountInsights,
  fetchMediaInsights,
  fetchRecentMedia,
} from "@/lib/instagram";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const accounts = await db
    .select()
    .from(schema.igAccounts)
    .where(eq(schema.igAccounts.status, "connected"));

  const max = Number(process.env.POLL_MAX_ACCOUNTS_PER_CYCLE || 50);
  const results: { creatorId: number; ok: boolean; error?: string }[] = [];

  for (const acc of accounts.slice(0, max)) {
    try {
      if (!acc.accessTokenEnc) throw new Error("sin token");
      const token = decryptToken(acc.accessTokenEnc);

      // 1) Snapshot de cuenta (followers, profile views)
      const account = await fetchAccountInsights(acc.igUserId, token);
      await db.insert(schema.metricSnapshots).values({
        creatorId: acc.creatorId,
        source: "graph_api",
        followers: account.followers,
        profileViews: account.profileViews,
        raw: account.raw,
      });

      // 2) Posts recientes + sus insights
      const media = await fetchRecentMedia(acc.igUserId, token, 15);
      for (const m of media) {
        const [post] = await db
          .insert(schema.posts)
          .values({
            creatorId: acc.creatorId,
            platform: "instagram",
            externalMediaId: m.id,
            mediaType: m.media_type,
            permalink: m.permalink,
            caption: m.caption,
            postedAt: m.timestamp ? new Date(m.timestamp) : null,
            source: "graph_api",
          })
          .onConflictDoUpdate({
            target: [schema.posts.externalMediaId, schema.posts.platform],
            set: { caption: m.caption },
          })
          .returning();

        const insights = await fetchMediaInsights(m.id, token, m.media_type);
        await db.insert(schema.metricSnapshots).values({
          creatorId: acc.creatorId,
          postId: post.id,
          source: "graph_api",
          likes: m.like_count ?? null,
          comments: m.comments_count ?? null,
          reach: insights.reach ?? null,
          saves: insights.saves ?? null,
          shares: insights.shares ?? null,
          videoViews: insights.videoViews ?? null,
        });
      }

      results.push({ creatorId: acc.creatorId, ok: true });
    } catch (e: any) {
      results.push({ creatorId: acc.creatorId, ok: false, error: String(e?.message ?? e) });
    }
  }

  return NextResponse.json({ polled: results.length, results });
}
