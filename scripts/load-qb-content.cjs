// Carga las 8 piezas de contenido de QB (mayo 2026) desde la pestaña Content de
// Modash. Con la regla anti-doble-conteo, los totales salen de estas piezas
// (EMV y followers siguen a nivel cuenta). Uso:
//   DATABASE_URL="..." node scripts/load-qb-content.cjs
const { neon } = require("@neondatabase/serverless");
const sql = neon(process.env.DATABASE_URL);
const MONTH = "2026-05";
const CAMPAIGN_ID = 1;

// handle, formato, fecha, { reach, impressions, videoViews, likes, comments }
const PIECES = [
  ["nataliabirkner", "STORY", "2026-05-31", { reach: 4600, impressions: 4600 }],
  ["nataliabirkner", "REEL", "2026-05-30", { videoViews: 4100 }],
  ["valentinaelenaaa", "STORY", "2026-05-27", { reach: 11400, impressions: 11400 }],
  ["valentinaelenaaa", "STORY", "2026-05-27", { reach: 11500, impressions: 11500 }],
  ["valentinafloresvf", "STORY", "2026-05-27", { reach: 19700, impressions: 19700 }],
  ["_latingirl", "REEL", "2026-05-27", { videoViews: 1100, likes: 65, comments: 17 }],
  ["_latingirl", "STORY", "2026-05-27", { reach: 4400, impressions: 4400 }],
  ["_latingirl", "STORY", "2026-05-27", { reach: 4400, impressions: 4400 }],
];

(async () => {
  // limpia piezas previas de QB de ese mes
  await sql`DELETE FROM metric_snapshots WHERE post_id IN (SELECT id FROM posts WHERE campaign_id=${CAMPAIGN_ID} AND period_month=${MONTH})`;
  await sql`DELETE FROM posts WHERE campaign_id=${CAMPAIGN_ID} AND period_month=${MONTH}`;

  let n = 0;
  for (const [handle, fmt, date, m] of PIECES) {
    const cr = await sql`SELECT id FROM creators WHERE handle=${handle} LIMIT 1`;
    if (!cr.length) { console.log("⚠ falta creator", handle); continue; }
    const cid = cr[0].id;
    const ext = `qb-${MONTH}-${handle}-${++n}`;
    const post = await sql`
      INSERT INTO posts (creator_id, campaign_id, platform, external_media_id, media_type, posted_at, period_month, source)
      VALUES (${cid}, ${CAMPAIGN_ID}, 'instagram', ${ext}, ${fmt}, ${date}, ${MONTH}, 'manual')
      RETURNING id`;
    const pid = post[0].id;
    await sql`
      INSERT INTO metric_snapshots (creator_id, post_id, period_month, source, reach, impressions, video_views, likes, comments)
      VALUES (${cid}, ${pid}, ${MONTH}, 'manual', ${m.reach ?? null}, ${m.impressions ?? null}, ${m.videoViews ?? null}, ${m.likes ?? null}, ${m.comments ?? null})`;
    console.log(`✓ ${handle} ${fmt} ${date}`);
  }
  console.log("8 piezas de QB cargadas.");
})().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
