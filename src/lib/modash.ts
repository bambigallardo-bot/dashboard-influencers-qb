// Cliente Modash (Módulo A — descubrimiento / dato público).
//
// OJO: la Discovery API NO es tiempo real (base refrescada periódicamente).
// Sirve para buscar creators y evaluar calidad de audiencia, no para monitoreo
// en vivo. Si no hay MODASH_API_KEY, devuelve datos demo para poder construir
// el dashboard sin contratar Modash. Docs: https://docs.modash.io/

const BASE = process.env.MODASH_BASE_URL || "https://api.modash.io/v1";

export function isConfigured(): boolean {
  return Boolean(process.env.MODASH_API_KEY);
}

function headers(): HeadersInit {
  return {
    Authorization: `Bearer ${process.env.MODASH_API_KEY}`,
    "Content-Type": "application/json",
  };
}

export async function searchInfluencers(query: string, platform = "instagram", limit = 10): Promise<any[]> {
  if (!isConfigured()) {
    return [
      {
        userId: "demo-1",
        username: `${query}_demo`,
        platform,
        followers: 125000,
        engagementRate: 0.034,
        fakeFollowers: 0.08,
        _source: "demo",
      },
    ];
  }
  const res = await fetch(`${BASE}/${platform}/search`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ query, limit }),
  });
  if (!res.ok) throw new Error(`Modash ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.results ?? json.data ?? [];
}

export async function getReport(userId: string, platform = "instagram"): Promise<any> {
  if (!isConfigured()) {
    return { userId, platform, _source: "demo", note: "Configura MODASH_API_KEY para datos reales" };
  }
  const res = await fetch(`${BASE}/${platform}/profile/${userId}/report`, { headers: headers() });
  if (!res.ok) throw new Error(`Modash ${res.status}: ${await res.text()}`);
  return res.json();
}
