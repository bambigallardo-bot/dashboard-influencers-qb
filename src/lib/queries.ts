// Consultas que alimentan la vista del cliente. Compartidas entre el server
// component (render inicial) y el endpoint /api/campaign/[token] (refresco vivo).

import { and, desc, eq, gte, inArray } from "drizzle-orm";

import { db, schema } from "@/db";

export type CreatorCard = {
  creatorId: number;
  handle: string;
  name: string | null;
  avatarUrl: string | null;
  source: string | null;
  followers: number | null;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalSaves: number;
  totalReach: number;
  totalImpressions: number;
  totalVideoViews: number;
  emv: number;
  creatorCost: number;
  stickerTaps: number;
  replies: number;
  followersGained: number;
  followersLost: number;
  engagementRate: number | null; // ER del perfil (PDF)
  posts: number;
  lastUpdate: string | null;
};

export type AudienceSlice = { label: string; weight: number };
export type CombinedAudience = {
  countries: AudienceSlice[];
  ages: AudienceSlice[];
  genders: AudienceSlice[];
  cities: AudienceSlice[];
  interests: AudienceSlice[];
  brands: AudienceSlice[];
  languages: AudienceSlice[];
  basedOnCreators: number; // cuántos creators aportaron demografía
};

export const EMPTY_AUDIENCE: CombinedAudience = {
  countries: [], ages: [], genders: [], cities: [], interests: [], brands: [], languages: [], basedOnCreators: 0,
};

const AUDIENCE_DIMS = ["countries", "ages", "genders", "cities", "interests", "brands", "languages"] as const;
const DIM_TOP: Record<string, number> = { countries: 8, ages: 8, genders: 3, cities: 6, interests: 8, brands: 8, languages: 5 };

export type CampaignView = {
  campaign: { name: string; client: string | null; status: string };
  totals: { followers: number; likes: number; comments: number; shares: number; saves: number; interactions: number; reach: number; impressions: number; videoViews: number; emv: number; creatorCost: number; emvRoi: number | null; engagementRate: number | null; stickerTaps: number; replies: number; followersGained: number; followersLost: number; followerNet: number; posts: number; creators: number };
  creators: CreatorCard[];
  series: { date: string; likes: number; comments: number; reach: number }[];
  audience: CombinedAudience;
  brandAccount: BrandAccount | null;
  content: ContentItem[];
  formatBreakdown: { format: string; views: number; interactions: number; count: number }[];
  pillarBreakdown: { pillar: string; views: number; interactions: number; count: number }[];
  highlights: string[]; // resumen automático sacado de los datos
  conclusions: string | null; // texto que escribe el equipo
  availableMonths: string[]; // "2026-06", … para el selector de mes
  selectedMonth: string | null;
  generatedAt: string;
};

export type ContentItem = {
  handle: string;
  format: string; // Reels / Stories / Carrusel / Posts
  mediaType: string | null;
  pillar: string | null;
  postedAt: string | null;
  permalink: string | null;
  views: number;
  reach: number;
  interactions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
};

function formatKind(mediaType: string | null): string {
  const t = (mediaType ?? "").toUpperCase();
  if (t.includes("STORY") || t.includes("HISTORIA")) return "Stories";
  if (t.includes("REEL") || t.includes("VIDEO")) return "Reels";
  if (t.includes("CAROUSEL") || t.includes("CARRUS")) return "Carrusel";
  return "Posts";
}

export type BrandAccount = {
  username: string | null;
  followers: number | null;
  followerGrowth: number | null;
  reach: number | null;
  profileViews: number | null;
  websiteClicks: number | null;
  accountsEngaged: number | null;
};

// Agrega desgloses por creator ponderando por seguidores -> composición de
// audiencia de TODA la campaña. "Con todos estos llegamos a este público."
function combineAudience(rows: any[]): CombinedAudience {
  const acc: Record<string, Map<string, number>> = {};
  for (const d of AUDIENCE_DIMS) acc[d] = new Map();
  let totalWeight = 0;
  let contributing = 0;

  for (const r of rows) {
    const w = r.followers && r.followers > 0 ? r.followers : 1;
    let used = false;
    for (const d of AUDIENCE_DIMS) {
      for (const s of (r[d] as any[]) ?? []) {
        const label = s.name ?? s.code ?? s.label;
        if (!label) continue;
        acc[d].set(label, (acc[d].get(label) ?? 0) + (s.weight ?? 0) * w);
        used = true;
      }
    }
    if (used) {
      totalWeight += w;
      contributing += 1;
    }
  }

  const finish = (m: Map<string, number>, top: number): AudienceSlice[] =>
    [...m.entries()]
      .map(([label, v]) => ({ label, weight: totalWeight ? v / totalWeight : 0 }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, top);

  return {
    countries: finish(acc.countries, DIM_TOP.countries),
    ages: finish(acc.ages, DIM_TOP.ages),
    genders: finish(acc.genders, DIM_TOP.genders),
    cities: finish(acc.cities, DIM_TOP.cities),
    interests: finish(acc.interests, DIM_TOP.interests),
    brands: finish(acc.brands, DIM_TOP.brands),
    languages: finish(acc.languages, DIM_TOP.languages),
    basedOnCreators: contributing,
  };
}

export async function getCampaignByToken(token: string, month?: string | null): Promise<CampaignView | null> {
  const [campaign] = await db
    .select()
    .from(schema.campaigns)
    .where(eq(schema.campaigns.shareToken, token))
    .limit(1);
  if (!campaign) return null;

  // Todos los vínculos campaña-creator (con su mes). Sirven para listar los
  // meses disponibles y para filtrar el roster del mes seleccionado.
  const allLinks = await db
    .select({ creatorId: schema.campaignCreators.creatorId, periodMonth: schema.campaignCreators.periodMonth })
    .from(schema.campaignCreators)
    .where(eq(schema.campaignCreators.campaignId, campaign.id));

  const availableMonths = [...new Set(allLinks.map((l) => l.periodMonth).filter((m): m is string => !!m))].sort(
    (a, b) => b.localeCompare(a),
  );
  // Mes activo: el pedido, o el más reciente disponible.
  const selectedMonth = month ?? availableMonths[0] ?? null;
  // Filtro de mes: si hay mes, exige periodMonth == mes.
  const monthFilter = (col: any) => (selectedMonth ? eq(col, selectedMonth) : undefined);

  const links = selectedMonth ? allLinks.filter((l) => l.periodMonth === selectedMonth) : allLinks;
  const creatorIds = [...new Set(links.map((l) => l.creatorId))];

  // Reportería de la cuenta de la marca (más reciente del mes activo).
  const baRows = await db
    .select()
    .from(schema.brandAccountStats)
    .where(and(eq(schema.brandAccountStats.campaignId, campaign.id), monthFilter(schema.brandAccountStats.periodMonth)))
    .orderBy(desc(schema.brandAccountStats.capturedAt))
    .limit(1);
  const brandAccount: BrandAccount | null = baRows[0]
    ? {
        username: baRows[0].username,
        followers: baRows[0].followers,
        followerGrowth: baRows[0].followerGrowth,
        reach: baRows[0].reach,
        profileViews: baRows[0].profileViews,
        websiteClicks: baRows[0].websiteClicks,
        accountsEngaged: baRows[0].accountsEngaged,
      }
    : null;

  // Conclusiones / resumen ejecutivo del mes (lo escribe el equipo).
  const sumRows = await db
    .select()
    .from(schema.campaignSummaries)
    .where(and(eq(schema.campaignSummaries.campaignId, campaign.id), monthFilter(schema.campaignSummaries.periodMonth)))
    .orderBy(desc(schema.campaignSummaries.capturedAt))
    .limit(1);
  const conclusions = sumRows[0]?.conclusions ?? null;

  const emptyView: CampaignView = {
    campaign: { name: campaign.name, client: campaign.client, status: campaign.status },
    totals: { followers: 0, likes: 0, comments: 0, shares: 0, saves: 0, interactions: 0, reach: 0, impressions: 0, videoViews: 0, emv: 0, creatorCost: 0, emvRoi: null, engagementRate: null, stickerTaps: 0, replies: 0, followersGained: 0, followersLost: 0, followerNet: 0, posts: 0, creators: 0 },
    creators: [],
    series: [],
    audience: EMPTY_AUDIENCE,
    brandAccount,
    content: [],
    formatBreakdown: [],
    pillarBreakdown: [],
    highlights: [],
    conclusions,
    availableMonths,
    selectedMonth,
    generatedAt: new Date().toISOString(),
  };
  if (creatorIds.length === 0) return emptyView;

  const creatorRows = await db
    .select()
    .from(schema.creators)
    .where(inArray(schema.creators.id, creatorIds));

  // Posts (piezas de contenido) del mes, para el desglose por formato/pilar.
  const postRows = await db
    .select()
    .from(schema.posts)
    .where(and(inArray(schema.posts.creatorId, creatorIds), monthFilter(schema.posts.periodMonth)));
  const postById = new Map(postRows.map((p) => [p.id, p]));
  const content: ContentItem[] = [];

  // Demografía: el desglose más reciente por creator (uno por creator).
  const audienceRows = await db
    .select()
    .from(schema.audienceBreakdowns)
    .where(
      and(
        inArray(schema.audienceBreakdowns.creatorId, creatorIds),
        monthFilter(schema.audienceBreakdowns.periodMonth),
      ),
    )
    .orderBy(desc(schema.audienceBreakdowns.capturedAt));
  const latestAudience = new Map<number, (typeof audienceRows)[number]>();
  for (const a of audienceRows) {
    if (!latestAudience.has(a.creatorId)) latestAudience.set(a.creatorId, a);
  }
  const audience = combineAudience([...latestAudience.values()]);

  // Para cada creator: snapshot de cuenta más reciente + agregados de posts.
  // Importante: los datos manuales/Modash se cargan a nivel CUENTA (sin post),
  // con los totales del mes -> esos también suman a likes/reach/emv. Los datos
  // de Graph API vienen a nivel POST. Así soportamos ambos sin doble conteo.
  const cards: CreatorCard[] = [];
  for (const c of creatorRows) {
    const snaps = await db
      .select()
      .from(schema.metricSnapshots)
      .where(and(eq(schema.metricSnapshots.creatorId, c.id), monthFilter(schema.metricSnapshots.periodMonth)))
      .orderBy(desc(schema.metricSnapshots.snapshotAt))
      .limit(500);

    const accountSnap = snaps.find((s) => s.postId == null);

    // último snapshot por post
    const byPost = new Map<number, (typeof snaps)[number]>();
    for (const s of snaps) {
      if (s.postId != null && !byPost.has(s.postId)) byPost.set(s.postId, s);
    }
    // Cada post = una pieza de contenido para el desglose por formato/pilar.
    for (const [postId, s] of byPost) {
      const p = postById.get(postId);
      const views = s.videoViews ?? s.impressions ?? s.reach ?? 0;
      content.push({
        handle: c.handle,
        format: formatKind(p?.mediaType ?? null),
        mediaType: p?.mediaType ?? null,
        pillar: p?.pillar ?? null,
        postedAt: p?.postedAt?.toISOString() ?? null,
        permalink: p?.permalink ?? null,
        views,
        reach: s.reach ?? 0,
        likes: s.likes ?? 0,
        comments: s.comments ?? 0,
        shares: s.shares ?? 0,
        saves: s.saves ?? 0,
        interactions: (s.likes ?? 0) + (s.comments ?? 0) + (s.shares ?? 0) + (s.saves ?? 0),
      });
    }
    // Evita doble conteo: si hay piezas (posts), los de engagement/alcance salen
    // SOLO de las piezas; si no, del agregado a nivel cuenta. EMV y costo se
    // toman de la cuenta + piezas (no se solapan).
    const hasPosts = byPost.size > 0;
    let likes = hasPosts ? 0 : accountSnap?.likes ?? 0;
    let comments = hasPosts ? 0 : accountSnap?.comments ?? 0;
    let shares = hasPosts ? 0 : accountSnap?.shares ?? 0;
    let saves = hasPosts ? 0 : accountSnap?.saves ?? 0;
    let reach = hasPosts ? 0 : accountSnap?.reach ?? 0;
    let impressions = hasPosts ? 0 : accountSnap?.impressions ?? 0;
    let videoViews = hasPosts ? 0 : accountSnap?.videoViews ?? 0;
    let stickerTaps = hasPosts ? 0 : accountSnap?.stickerTaps ?? 0;
    let replies = hasPosts ? 0 : accountSnap?.replies ?? 0;
    let emv = accountSnap?.emv ?? 0;
    let creatorCost = accountSnap?.creatorCost ?? 0;
    // Balance de seguidores: siempre a nivel cuenta (no por pieza).
    const followersGained = accountSnap?.followersGained ?? 0;
    const followersLost = accountSnap?.followersLost ?? 0;
    for (const s of byPost.values()) {
      likes += s.likes ?? 0;
      comments += s.comments ?? 0;
      shares += s.shares ?? 0;
      saves += s.saves ?? 0;
      reach += s.reach ?? 0;
      impressions += s.impressions ?? 0;
      videoViews += s.videoViews ?? 0;
      stickerTaps += s.stickerTaps ?? 0;
      replies += s.replies ?? 0;
      emv += s.emv ?? 0;
      creatorCost += s.creatorCost ?? 0;
    }

    cards.push({
      creatorId: c.id,
      handle: c.handle,
      name: c.name,
      avatarUrl: c.avatarUrl,
      source: accountSnap?.source ?? snaps[0]?.source ?? null,
      followers: accountSnap?.followers ?? null,
      totalLikes: likes,
      totalComments: comments,
      totalShares: shares,
      totalSaves: saves,
      totalReach: reach,
      totalImpressions: impressions,
      totalVideoViews: videoViews,
      emv,
      creatorCost,
      stickerTaps,
      replies,
      followersGained,
      followersLost,
      engagementRate: (latestAudience.get(c.id) as any)?.engagementRate ?? null,
      posts: byPost.size,
      lastUpdate: snaps[0]?.snapshotAt?.toISOString() ?? null,
    });
  }

  // Serie de tiempo de los últimos 30 días (suma diaria de engagement de posts).
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recent = await db
    .select()
    .from(schema.metricSnapshots)
    .where(
      and(
        inArray(schema.metricSnapshots.creatorId, creatorIds),
        gte(schema.metricSnapshots.snapshotAt, since),
        monthFilter(schema.metricSnapshots.periodMonth),
      ),
    );
  const dayMap = new Map<string, { likes: number; comments: number; reach: number }>();
  for (const s of recent) {
    if (s.postId == null) continue;
    const day = s.snapshotAt.toISOString().slice(0, 10);
    const d = dayMap.get(day) ?? { likes: 0, comments: 0, reach: 0 };
    d.likes += s.likes ?? 0;
    d.comments += s.comments ?? 0;
    d.reach += s.reach ?? 0;
    dayMap.set(day, d);
  }
  const series = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }));

  const agg = cards.reduce(
    (acc, c) => ({
      followers: acc.followers + (c.followers ?? 0),
      likes: acc.likes + c.totalLikes,
      comments: acc.comments + c.totalComments,
      shares: acc.shares + c.totalShares,
      saves: acc.saves + c.totalSaves,
      reach: acc.reach + c.totalReach,
      impressions: acc.impressions + c.totalImpressions,
      videoViews: acc.videoViews + c.totalVideoViews,
      emv: acc.emv + c.emv,
      creatorCost: acc.creatorCost + c.creatorCost,
      stickerTaps: acc.stickerTaps + c.stickerTaps,
      replies: acc.replies + c.replies,
      followersGained: acc.followersGained + c.followersGained,
      followersLost: acc.followersLost + c.followersLost,
      posts: acc.posts + c.posts,
      creators: acc.creators + 1,
    }),
    { followers: 0, likes: 0, comments: 0, shares: 0, saves: 0, reach: 0, impressions: 0, videoViews: 0, emv: 0, creatorCost: 0, stickerTaps: 0, replies: 0, followersGained: 0, followersLost: 0, posts: 0, creators: 0 },
  );
  const interactions = agg.likes + agg.comments + agg.shares + agg.saves;
  const totals = {
    ...agg,
    interactions,
    // ROI de EMV solo si hubo inversión (cash o valor de canje). Si es canje $0, null.
    emvRoi: agg.creatorCost > 0 ? agg.emv / agg.creatorCost : null,
    followerNet: agg.followersGained - agg.followersLost,
    // Engagement rate de campaña = interacciones / alcance (si hay alcance).
    engagementRate: agg.reach > 0 ? (interactions / agg.reach) * 100 : null,
  };

  // Desglose por formato (Reels/Stories/Carrusel) y por pilar.
  const groupBy = (key: "format" | "pillar") => {
    const m = new Map<string, { views: number; interactions: number; count: number }>();
    for (const item of content) {
      const k = (key === "pillar" ? item.pillar : item.format) || (key === "pillar" ? "Sin pilar" : "Otros");
      const g = m.get(k) ?? { views: 0, interactions: 0, count: 0 };
      g.views += item.views;
      g.interactions += item.interactions;
      g.count += 1;
      m.set(k, g);
    }
    return [...m.entries()].map(([k, v]) => ({ [key]: k, ...v })).sort((a, b) => b.views - a.views);
  };
  const formatBreakdown = groupBy("format") as { format: string; views: number; interactions: number; count: number }[];
  const pillarBreakdown = content.some((c) => c.pillar)
    ? (groupBy("pillar") as { pillar: string; views: number; interactions: number; count: number }[])
    : [];
  content.sort((a, b) => b.views - a.views);

  // Highlights automáticos (resumen sacado de los datos).
  const nf = (n: number) => n.toLocaleString("es-CL");
  const highlights: string[] = [];
  highlights.push(`Alcance total de ${nf(totals.reach)} con ${totals.creators} creators y ${content.length || totals.posts} piezas de contenido.`);
  if (totals.emv) highlights.push(`Valor generado (EMV) de CLP ${nf(totals.emv)}${totals.emvRoi ? `, ${totals.emvRoi.toFixed(1)}× la inversión` : ""}.`);
  if (totals.engagementRate != null) highlights.push(`Engagement rate de ${totals.engagementRate.toFixed(2)}% sobre el alcance.`);
  if (audience.countries[0] || audience.genders[0] || audience.ages[0]) {
    const parts: string[] = [];
    if (audience.countries[0]) parts.push(`${audience.countries[0].label} (${(audience.countries[0].weight * 100).toFixed(0)}%)`);
    if (audience.genders[0]) parts.push(audience.genders[0].label.toLowerCase());
    if (audience.ages[0]) parts.push(`${audience.ages[0].label} años`);
    highlights.push(`Audiencia mayoritariamente de ${parts.join(", ")}.`);
  }
  if (formatBreakdown[0]) {
    const totalV = formatBreakdown.reduce((s, f) => s + f.views, 0) || 1;
    highlights.push(`Formato más visto: ${formatBreakdown[0].format} (${((formatBreakdown[0].views / totalV) * 100).toFixed(0)}% de las views).`);
  }
  if (brandAccount?.followers) {
    highlights.push(
      `La cuenta @${brandAccount.username ?? "de la marca"} suma ${nf(brandAccount.followers)} seguidores` +
        (brandAccount.profileViews ? ` y registró ${nf(brandAccount.profileViews)} visitas al perfil.` : "."),
    );
  }

  return {
    campaign: { name: campaign.name, client: campaign.client, status: campaign.status },
    totals,
    creators: cards,
    series,
    audience,
    brandAccount,
    content,
    formatBreakdown,
    pillarBreakdown,
    highlights,
    conclusions,
    availableMonths,
    selectedMonth,
    generatedAt: new Date().toISOString(),
  };
}
