"use client";

// Formulario interno para que el EQUIPO cargue los datos del PDF de Modash
// (métricas + demografía) sin tocar CSV ni código. Punto y click.
//
// Pide una vez la "clave de acceso" (= ADMIN_SECRET del deploy), la guarda en el
// navegador, y desde ahí: elige campaña, mes y creator, escribe los números del
// PDF, y guarda. Eso alimenta el dashboard del cliente.

import { useEffect, useState } from "react";

type Campaign = {
  id: number;
  name: string;
  client: string | null;
  shareToken: string;
  months: string[];
  roster: { handle: string; periodMonth: string | null }[];
};

// "Chile: 67" / "Chile 67" / "25-34: 43"  ->  { name, weight }
function parseLines(text: string): { name: string; weight: number }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(.+?)[:\t]?\s+([\d.]+)\s*%?$/);
      if (!m) return null;
      return { name: m[1].replace(/[:]$/, "").trim(), weight: parseFloat(m[2]) };
    })
    .filter((x): x is { name: string; weight: number } => !!x);
}

const METRICS = [
  ["followers", "Seguidores"],
  ["reach", "Alcance"],
  ["impressions", "Impresiones"],
  ["videoViews", "Video views"],
  ["likes", "Likes"],
  ["comments", "Comentarios"],
  ["emv", "EMV (CLP)"],
] as const;

export default function AdminPage() {
  const [key, setKey] = useState("");
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // formulario
  const [campaignId, setCampaignId] = useState<number | null>(null);
  const [month, setMonth] = useState("");
  const [handle, setHandle] = useState("");
  const [enteredBy, setEnteredBy] = useState("");
  const [metrics, setMetrics] = useState<Record<string, string>>({});
  const [countries, setCountries] = useState("");
  const [ages, setAges] = useState("");
  const [genders, setGenders] = useState("");

  useEffect(() => {
    const k = localStorage.getItem("dash_admin_key");
    if (k) {
      setKey(k);
      setSavedKey(k);
    }
  }, []);

  async function loadCampaigns(k: string) {
    setError(null);
    const res = await fetch("/api/admin/campaigns", { headers: { Authorization: `Bearer ${k}` } });
    if (!res.ok) {
      setError("Clave incorrecta o sin acceso.");
      setSavedKey(null);
      return;
    }
    const data = (await res.json()) as Campaign[];
    setCampaigns(data);
    setSavedKey(k);
    localStorage.setItem("dash_admin_key", k);
    if (data[0]) {
      setCampaignId(data[0].id);
      setMonth(data[0].months[0] ?? "");
    }
  }

  const campaign = campaigns.find((c) => c.id === campaignId);
  const rosterHandles = [...new Set((campaign?.roster ?? []).map((r) => r.handle))];

  async function save() {
    if (!savedKey || !campaignId || !handle || !month) {
      setError("Faltan campaña, mes o creator.");
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const h = handle.replace(/^@/, "").trim();
      // 1) asegura que el creator esté en el roster del mes
      await fetch("/api/admin/campaigns", {
        method: "POST",
        headers: { Authorization: `Bearer ${savedKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId, periodMonth: month, creators: [h] }),
      });
      // 2) métricas
      const metricBody: Record<string, unknown> = { handle: h, periodMonth: month, enteredBy };
      for (const [k] of METRICS) if (metrics[k]) metricBody[k] = Number(metrics[k]);
      await fetch("/api/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(metricBody),
      });
      // 3) demografía
      const co = parseLines(countries);
      const ag = parseLines(ages);
      const ge = parseLines(genders);
      if (co.length || ag.length || ge.length) {
        await fetch("/api/audience", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            handle: h,
            periodMonth: month,
            followers: metrics.followers ? Number(metrics.followers) : undefined,
            countries: co,
            ages: ag,
            genders: ge,
          }),
        });
      }
      setOk(`✅ Guardado: @${h} (${month}). Recarga el dashboard del cliente para verlo.`);
      // limpia métricas/demografía, mantiene campaña y mes
      setMetrics({});
      setCountries("");
      setAges("");
      setGenders("");
      setHandle("");
      loadCampaigns(savedKey);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  // ---- Pantalla de login ----
  if (!savedKey) {
    return (
      <main className="mx-auto max-w-md p-8">
        <h1 className="text-xl font-bold">Carga de datos — interno</h1>
        <p className="mt-2 text-sm text-gray-600">Ingresa la clave de acceso del equipo.</p>
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Clave de acceso"
          className="mt-4 w-full rounded-lg border px-3 py-2"
        />
        <button
          onClick={() => loadCampaigns(key)}
          className="mt-3 w-full rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white"
        >
          Entrar
        </button>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </main>
    );
  }

  // ---- Formulario ----
  return (
    <main className="mx-auto max-w-2xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold">Cargar datos del PDF de Modash</h1>
        {campaign && (
          <a className="text-sm text-indigo-600 underline" href={`/c/${campaign.shareToken}`} target="_blank">
            ver dashboard →
          </a>
        )}
      </div>

      <div className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
        <div className="grid grid-cols-2 gap-4">
          <label className="text-sm">
            Campaña
            <select
              value={campaignId ?? ""}
              onChange={(e) => setCampaignId(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.client ? `${c.client} — ${c.name}` : c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Mes (AAAA-MM)
            <input
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              placeholder="2026-06"
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </label>
        </div>

        <label className="block text-sm">
          Creator (handle, sin @)
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            list="roster"
            placeholder="nataliabirkner"
            className="mt-1 w-full rounded-lg border px-3 py-2"
          />
          <datalist id="roster">
            {rosterHandles.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-gray-600">Métricas (del PDF / Modash)</legend>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {METRICS.map(([k, label]) => (
              <label key={k} className="text-xs text-gray-500">
                {label}
                <input
                  type="number"
                  value={metrics[k] ?? ""}
                  onChange={(e) => setMetrics((m) => ({ ...m, [k]: e.target.value }))}
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
                />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-gray-600">
            Demografía — una línea por ítem, formato <code>Etiqueta: %</code>
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs text-gray-500">
              Países
              <textarea
                value={countries}
                onChange={(e) => setCountries(e.target.value)}
                rows={6}
                placeholder={"Chile: 67\nArgentina: 8\nPerú: 7"}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
            <label className="text-xs text-gray-500">
              Edad
              <textarea
                value={ages}
                onChange={(e) => setAges(e.target.value)}
                rows={6}
                placeholder={"18-24: 31\n25-34: 43\n35-44: 16"}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
            <label className="text-xs text-gray-500">
              Género
              <textarea
                value={genders}
                onChange={(e) => setGenders(e.target.value)}
                rows={6}
                placeholder={"Femenino: 69\nMasculino: 31"}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
          </div>
        </fieldset>

        <label className="block text-sm">
          Cargado por (opcional)
          <input
            value={enteredBy}
            onChange={(e) => setEnteredBy(e.target.value)}
            placeholder="tu nombre"
            className="mt-1 w-full rounded-lg border px-3 py-2"
          />
        </label>

        <button
          onClick={save}
          disabled={busy}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white disabled:opacity-50"
        >
          {busy ? "Guardando…" : "Guardar datos del creator"}
        </button>
        {ok && <p className="text-sm text-green-600">{ok}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      <p className="mt-4 text-xs text-gray-400">
        Tip: carga un creator a la vez. Los totales y gráficos del dashboard se recalculan solos.
      </p>
    </main>
  );
}
