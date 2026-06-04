import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Fuentes de métricas. TODA métrica vive en metricSnapshots como serie de tiempo,
// sin importar de dónde vino. Eso resuelve el "muy poca data": guardamos histórico.
//   graph_api -> conectado vía OAuth (automático, casi en vivo)
//   manual    -> lo que el creator nos manda y rellenamos (form / CSV)
//   modash    -> dato público / descubrimiento

export const creators = pgTable(
  "creators",
  {
    id: serial("id").primaryKey(),
    handle: text("handle").notNull(),
    platform: text("platform").notNull().default("instagram"),
    name: text("name"),
    email: text("email"),
    avatarUrl: text("avatar_url"),
    modashUserId: text("modash_user_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ handleIdx: uniqueIndex("uq_creator_handle_platform").on(t.handle, t.platform) }),
);

// Cuenta IG Business/Creator conectada vía OAuth (Módulo B).
export const igAccounts = pgTable("ig_accounts", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").references(() => creators.id).notNull().unique(),
  igUserId: text("ig_user_id").notNull(),
  username: text("username"),
  // Token CIFRADO (AES-GCM). Nunca en claro. Ver src/lib/crypto.ts
  accessTokenEnc: text("access_token_enc"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  status: text("status").notNull().default("not_connected"),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
});

// Reportería de la CUENTA propia de la marca (ej. @qb_restaurant) durante el
// mes: seguidores, crecimiento, alcance del perfil, visitas, clics. Se puede
// llenar a mano (IG Insights de QB) o, a futuro, vía la Graph API de QB.
export const brandAccountStats = pgTable("brand_account_stats", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaign_id").references(() => campaigns.id).notNull(),
  periodMonth: text("period_month"),
  username: text("username"),
  followers: integer("followers"),
  followerGrowth: integer("follower_growth"), // +/- en el mes
  reach: integer("reach"),
  profileViews: integer("profile_views"),
  websiteClicks: integer("website_clicks"),
  accountsEngaged: integer("accounts_engaged"),
  capturedAt: timestamp("captured_at", { withTimezone: true }).defaultNow().notNull(),
});

// Conclusiones / resumen ejecutivo por campaña y mes (lo escribe el equipo).
export const campaignSummaries = pgTable("campaign_summaries", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaign_id").references(() => campaigns.id).notNull(),
  periodMonth: text("period_month"),
  conclusions: text("conclusions"),
  capturedAt: timestamp("captured_at", { withTimezone: true }).defaultNow().notNull(),
});

export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  client: text("client"),
  status: text("status").notNull().default("active"),
  // Link secreto para el cliente: /c/<shareToken>
  shareToken: text("share_token").notNull().unique(),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  // Cuenta IG de la MARCA (ej. QB) conectada para autollenar brand_account_stats.
  brandIgUserId: text("brand_ig_user_id"),
  brandIgUsername: text("brand_ig_username"),
  brandTokenEnc: text("brand_token_enc"), // token cifrado (AES-GCM)
  brandTokenExpiresAt: timestamp("brand_token_expires_at", { withTimezone: true }),
});

// Roster por mes: una campaña always-on (ej. QB) tiene distintos creators cada
// mes. periodMonth = "YYYY-MM". El roster se filtra por mes en la vista.
export const campaignCreators = pgTable(
  "campaign_creators",
  {
    campaignId: integer("campaign_id").references(() => campaigns.id).notNull(),
    creatorId: integer("creator_id").references(() => creators.id).notNull(),
    periodMonth: text("period_month"), // "2026-06"; null = sin mes (campaña simple)
  },
  (t) => ({ pk: uniqueIndex("pk_campaign_creator").on(t.campaignId, t.creatorId, t.periodMonth) }),
);

export const posts = pgTable(
  "posts",
  {
    id: serial("id").primaryKey(),
    creatorId: integer("creator_id").references(() => creators.id).notNull(),
    campaignId: integer("campaign_id").references(() => campaigns.id),
    platform: text("platform").notNull().default("instagram"),
    externalMediaId: text("external_media_id"),
    mediaType: text("media_type"), // IMAGE / VIDEO / REEL / STORY / CAROUSEL
    permalink: text("permalink"),
    caption: text("caption"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    pillar: text("pillar"), // concepto/pilar (ej. Diseño, Editor AI, IP69)
    periodMonth: text("period_month"), // "2026-06" para filtrar contenido por mes
    source: text("source").notNull().default("graph_api"),
  },
  (t) => ({
    mediaIdx: uniqueIndex("uq_post_media_platform").on(t.externalMediaId, t.platform),
    creatorIdx: index("ix_post_creator").on(t.creatorId),
  }),
);

export const metricSnapshots = pgTable(
  "metric_snapshots",
  {
    id: serial("id").primaryKey(),
    creatorId: integer("creator_id").references(() => creators.id).notNull(),
    postId: integer("post_id").references(() => posts.id),
    snapshotAt: timestamp("snapshot_at", { withTimezone: true }).defaultNow().notNull(),
    source: text("source").notNull(),

    // nivel cuenta
    followers: integer("followers"),
    profileViews: integer("profile_views"),
    // nivel contenido
    likes: integer("likes"),
    comments: integer("comments"),
    shares: integer("shares"),
    saves: integer("saves"),
    reach: integer("reach"),
    impressions: integer("impressions"),
    videoViews: integer("video_views"),
    engagementRate: doublePrecision("engagement_rate"),
    emv: integer("emv"), // Earned Media Value (en la moneda del cliente, ej. CLP)
    creatorCost: integer("creator_cost"), // inversión pagada al creator (para ROI)
    followersGained: integer("followers_gained"), // seguidores ganados en el periodo
    followersLost: integer("followers_lost"),
    stickerTaps: integer("sticker_taps"), // toques a stickers en stories
    replies: integer("replies"), // respuestas a stories

    periodMonth: text("period_month"), // "2026-06" para datos manuales por mes
    enteredBy: text("entered_by"), // quién cargó el dato manual
    raw: jsonb("raw"),
  },
  (t) => ({
    creatorTimeIdx: index("ix_snapshot_creator_time").on(t.creatorId, t.snapshotAt),
    sourceIdx: index("ix_snapshot_source").on(t.source),
  }),
);

// Demografía de audiencia por creator (lo que Modash da por perfil, pero que
// nadie te SUMA a nivel campaña). Aquí guardamos el desglose de cada creator
// para luego agregarlo ponderado por seguidores -> "con todos estos llegamos
// a este público". Cada array es [{ name/code, weight }] con weight en 0..1.
export const audienceBreakdowns = pgTable(
  "audience_breakdowns",
  {
    id: serial("id").primaryKey(),
    creatorId: integer("creator_id").references(() => creators.id).notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).defaultNow().notNull(),
    source: text("source").notNull().default("manual"), // modash | manual
    periodMonth: text("period_month"), // "2026-06"
    followers: integer("followers"), // peso para la agregación
    countries: jsonb("countries"), // [{ name: "Chile", weight: 0.62 }, ...]
    cities: jsonb("cities"),
    ages: jsonb("ages"), // [{ code: "25-34", weight: 0.41 }, ...]
    genders: jsonb("genders"), // [{ code: "FEMALE", weight: 0.58 }, ...]
    interests: jsonb("interests"),
    languages: jsonb("languages"),
    brands: jsonb("brands"), // brand affinity de la audiencia
    engagementRate: doublePrecision("engagement_rate"), // del perfil (PDF)
    avgLikes: integer("avg_likes"),
    raw: jsonb("raw"),
  },
  (t) => ({ creatorIdx: index("ix_audience_creator").on(t.creatorId, t.capturedAt) }),
);
