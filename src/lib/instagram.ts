// Cliente de la Instagram Graph API (Módulo B — dato autenticado).
//
// Flujo: el creator se conecta con Facebook Login -> obtenemos token de su IG
// Business/Creator -> leemos métricas que SOLO ve el dueño (reach, saves, etc.).
// Ver docs/meta-app-setup.md.
//
// Realidad de "tiempo real": likes/comments se refrescan rápido; reach/impressions
// los actualiza Meta ~cada hora y hay rate limits. El poller respeta eso.

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v21.0";
const BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta ${name}. Ver .env.example`);
  return v;
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Graph API ${res.status}: ${await res.text()}`);
  return res.json();
}

// URL a la que mandamos al creator para que autorice (paso 0 del OAuth).
export function authorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env("META_APP_ID"),
    redirect_uri: env("META_REDIRECT_URI"),
    state,
    response_type: "code",
    scope: [
      "instagram_basic",
      "instagram_manage_insights",
      "pages_show_list",
      "pages_read_engagement",
      "business_management",
    ].join(","),
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
}

export async function exchangeCodeForToken(code: string): Promise<{ access_token: string }> {
  const params = new URLSearchParams({
    client_id: env("META_APP_ID"),
    client_secret: env("META_APP_SECRET"),
    redirect_uri: env("META_REDIRECT_URI"),
    code,
  });
  return getJson(`${BASE}/oauth/access_token?${params}`);
}

export async function getLongLivedToken(shortToken: string): Promise<{ access_token: string; expires_in: number }> {
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: env("META_APP_ID"),
    client_secret: env("META_APP_SECRET"),
    fb_exchange_token: shortToken,
  });
  return getJson(`${BASE}/oauth/access_token?${params}`);
}

export async function getIgBusinessAccount(token: string): Promise<{ id: string; username: string } | null> {
  const params = new URLSearchParams({
    fields: "instagram_business_account{id,username}",
    access_token: token,
  });
  const data = await getJson(`${BASE}/me/accounts?${params}`);
  for (const page of data.data ?? []) {
    if (page.instagram_business_account) return page.instagram_business_account;
  }
  return null;
}

export async function fetchAccountInsights(igUserId: string, token: string) {
  const p = new URLSearchParams({ fields: "followers_count,media_count,username", access_token: token });
  const profile = await getJson(`${BASE}/${igUserId}?${p}`);

  let profileViews: number | null = null;
  try {
    const ip = new URLSearchParams({ metric: "profile_views", period: "day", access_token: token });
    const ins = await getJson(`${BASE}/${igUserId}/insights?${ip}`);
    const m = (ins.data ?? []).find((x: any) => x.name === "profile_views");
    profileViews = m?.values?.at(-1)?.value ?? null;
  } catch {
    /* insights de cuenta pueden no estar disponibles según permisos */
  }

  return {
    followers: profile.followers_count ?? null,
    username: profile.username ?? null,
    profileViews,
    raw: profile,
  };
}

// Insights de la cuenta de la MARCA (ej. QB) para llenar brand_account_stats.
// followers_count (perfil) + insights del rango (mes de la campaña, o reciente).
// OJO formato Graph v25: `reach` usa period=day (sumamos los días); las métricas
// nuevas (accounts_engaged, profile_views, website_clicks) usan metric_type=total_value.
export async function fetchBrandInsights(
  igUserId: string,
  token: string,
  range?: { since: number; until: number },
) {
  const out: {
    username: string | null;
    followers: number | null;
    reach: number | null;
    profileViews: number | null;
    websiteClicks: number | null;
    accountsEngaged: number | null;
  } = { username: null, followers: null, reach: null, profileViews: null, websiteClicks: null, accountsEngaged: null };

  try {
    const p = new URLSearchParams({ fields: "followers_count,username", access_token: token });
    const prof = await getJson(`${BASE}/${igUserId}?${p}`);
    out.followers = prof.followers_count ?? null;
    out.username = prof.username ?? null;
  } catch {
    /* perfil no disponible */
  }

  const base = (extra: Record<string, string>) =>
    new URLSearchParams({
      access_token: token,
      ...extra,
      ...(range ? { since: String(range.since), until: String(range.until) } : {}),
    });

  // reach: period=day -> sumamos los valores diarios del rango.
  try {
    const r = await getJson(`${BASE}/${igUserId}/insights?${base({ metric: "reach", period: "day" })}`);
    const vals: any[] = r.data?.[0]?.values ?? [];
    const sum = vals.reduce((s, v) => s + (v.value ?? 0), 0);
    out.reach = sum || null;
  } catch {
    /* reach no disponible */
  }

  // Métricas nuevas: metric_type=total_value -> un solo total del rango.
  const grab = async (metric: string, key: keyof typeof out) => {
    try {
      const r = await getJson(`${BASE}/${igUserId}/insights?${base({ metric, period: "day", metric_type: "total_value" })}`);
      const v = r.data?.[0]?.total_value?.value;
      if (v != null) (out as any)[key] = v;
    } catch {
      /* métrica no soportada en esta cuenta/versión */
    }
  };
  await grab("profile_views", "profileViews");
  await grab("website_clicks", "websiteClicks");
  await grab("accounts_engaged", "accountsEngaged");

  return out;
}

export async function fetchRecentMedia(igUserId: string, token: string, limit = 25): Promise<any[]> {
  const p = new URLSearchParams({
    fields: "id,caption,media_type,permalink,timestamp,like_count,comments_count",
    limit: String(limit),
    access_token: token,
  });
  const data = await getJson(`${BASE}/${igUserId}/media?${p}`);
  return data.data ?? [];
}

export async function fetchMediaInsights(mediaId: string, token: string, mediaType: string) {
  let metrics = "reach,saved,shares";
  if (mediaType === "VIDEO") metrics += ",views";
  try {
    const p = new URLSearchParams({ metric: metrics, access_token: token });
    const data = await getJson(`${BASE}/${mediaId}/insights?${p}`);
    const map: Record<string, string> = { reach: "reach", saved: "saves", shares: "shares", views: "videoViews" };
    const out: Record<string, number> = {};
    for (const m of data.data ?? []) {
      const key = map[m.name];
      if (key) out[key] = m.values?.at(-1)?.value ?? 0;
    }
    return out;
  } catch {
    return {};
  }
}
