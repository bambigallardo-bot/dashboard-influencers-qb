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
  ["shares", "Shares"],
  ["saves", "Guardados"],
  ["stickerTaps", "Sticker taps"],
  ["replies", "Respuestas (stories)"],
  ["emv", "EMV (CLP)"],
  ["creatorCost", "Inversión/canje (CLP)"],
  ["followersGained", "Seguidores ganados"],
  ["followersLost", "Seguidores perdidos"],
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
  // pieza de contenido (opcional): si se llena permalink, crea un post
  const [permalink, setPermalink] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [postedAt, setPostedAt] = useState("");
  const [pillar, setPillar] = useState("");
  const [countries, setCountries] = useState("");
  const [ages, setAges] = useState("");
  const [genders, setGenders] = useState("");

  // carga de PDF
  const [files, setFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<string | null>(null);

  // conclusiones / resumen ejecutivo
  const [conclusions, setConclusions] = useState("");
  async function saveConclusions() {
    if (!savedKey || !campaignId || !month) {
      setError("Elige campaña y mes.");
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/summary", {
        method: "POST",
        headers: { Authorization: `Bearer ${savedKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId, periodMonth: month, conclusions }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "error");
      setOk("✅ Conclusiones guardadas.");
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  // cuenta de la marca (ej. QB)
  const [brand, setBrand] = useState<Record<string, string>>({});

  async function saveBrand() {
    if (!savedKey || !campaignId || !month) {
      setError("Elige campaña y mes.");
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const body: Record<string, unknown> = { campaignId, periodMonth: month, username: brand.username || undefined };
      for (const k of ["followers", "followerGrowth", "reach", "profileViews", "websiteClicks", "accountsEngaged"]) {
        if (brand[k]) body[k] = Number(brand[k]);
      }
      const res = await fetch("/api/brand-account", {
        method: "POST",
        headers: { Authorization: `Bearer ${savedKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).error || "error");
      setOk("✅ Datos de la cuenta de la marca guardados.");
      setBrand({});
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function uploadPdfs() {
    if (!savedKey || !campaignId || !month || !files?.length) {
      setError("Elige campaña, mes y al menos un PDF.");
      return;
    }
    setUploading(true);
    setUploadResult(null);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("periodMonth", month);
      fd.append("campaignId", String(campaignId));
      Array.from(files).forEach((f) => fd.append("files", f));
      const res = await fetch("/api/upload-pdf", {
        method: "POST",
        headers: { Authorization: `Bearer ${savedKey}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "error al subir");
      const okN = data.results.filter((r: any) => r.ok).length;
      setUploadResult(
        `✅ ${okN}/${data.processed} PDF cargados — ` +
          data.results.map((r: any) => `${r.ok ? "✓" : "✗"} ${r.handle || r.file}`).join(" · "),
      );
      setFiles(null);
      loadCampaigns(savedKey);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setUploading(false);
    }
  }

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
      // 2) métricas (+ pieza de contenido si se llenó permalink)
      const metricBody: Record<string, unknown> = { handle: h, periodMonth: month, enteredBy };
      for (const [k] of METRICS) if (metrics[k]) metricBody[k] = Number(metrics[k]);
      if (permalink) {
        metricBody.permalink = permalink;
        if (mediaType) metricBody.mediaType = mediaType;
        if (postedAt) metricBody.postedAt = postedAt;
        if (pillar) metricBody.pillar = pillar;
      }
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
      setPermalink("");
      setMediaType("");
      setPostedAt("");
      setPillar("");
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
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Cargar datos de Modash</h1>
        {campaign && (
          <a className="text-sm text-indigo-600 underline" href={`/c/${campaign.shareToken}`} target="_blank">
            ver dashboard →
          </a>
        )}
      </div>

      {/* Selección compartida: campaña + mes */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border bg-white p-5 shadow-sm">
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

      {/* Carga por PDF — recomendado */}
      <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/50 p-5 shadow-sm">
        <h2 className="font-semibold">
          📄 Subir PDF(s) de Modash <span className="text-xs font-normal text-indigo-600">— recomendado</span>
        </h2>
        <p className="mt-1 text-xs text-gray-500">
          Arrastra los reportes PDF de los creators (uno o varios). Se extrae todo automáticamente:
          audiencia, intereses, marcas, idiomas, seguidores, engagement.
        </p>
        <input
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={(e) => setFiles(e.target.files)}
          className="mt-3 block w-full text-sm"
        />
        <button
          onClick={uploadPdfs}
          disabled={uploading}
          className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {uploading ? "Procesando…" : "Subir y procesar PDFs"}
        </button>
        {uploadResult && <p className="mt-2 text-xs text-green-700">{uploadResult}</p>}
      </div>

      {/* Carga manual — alternativa / edición */}
      <div className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-600">…o cargar/corregir un creator a mano</h2>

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
            Pieza de contenido (opcional) — si la llenas, las métricas de arriba se asocian a este post
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="col-span-2 text-xs text-gray-500 sm:col-span-1">
              Formato
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value)}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              >
                <option value="">—</option>
                <option value="REEL">Reel</option>
                <option value="STORY">Story</option>
                <option value="CAROUSEL">Carrusel</option>
                <option value="IMAGE">Post/Foto</option>
                <option value="VIDEO">Video</option>
              </select>
            </label>
            <label className="text-xs text-gray-500">
              Fecha
              <input
                type="date"
                value={postedAt}
                onChange={(e) => setPostedAt(e.target.value)}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
            <label className="text-xs text-gray-500">
              Pilar/concepto
              <input
                value={pillar}
                onChange={(e) => setPillar(e.target.value)}
                placeholder="ej. Diseño"
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
            <label className="col-span-2 text-xs text-gray-500 sm:col-span-4">
              Link del post (permalink)
              <input
                value={permalink}
                onChange={(e) => setPermalink(e.target.value)}
                placeholder="https://www.instagram.com/p/..."
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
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

      {/* Cuenta de la marca (IG de QB) */}
      <div className="space-y-3 rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-600">Cuenta de la marca en Instagram (ej. QB)</h2>
        <p className="text-xs text-gray-400">
          De IG Insights de QB para el mes elegido. (A futuro se puede autollenar con la Graph API de QB.)
        </p>
        <input
          value={brand.username ?? ""}
          onChange={(e) => setBrand((b) => ({ ...b, username: e.target.value }))}
          placeholder="usuario IG de la marca (ej. qb_restaurant)"
          className="w-full rounded-lg border px-3 py-2 text-sm"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["followers", "Seguidores"],
            ["followerGrowth", "Crecimiento (+/-)"],
            ["reach", "Alcance"],
            ["profileViews", "Visitas perfil"],
            ["websiteClicks", "Clics al sitio"],
            ["accountsEngaged", "Cuentas que interactúan"],
          ].map(([k, label]) => (
            <label key={k} className="text-xs text-gray-500">
              {label}
              <input
                type="number"
                value={brand[k] ?? ""}
                onChange={(e) => setBrand((b) => ({ ...b, [k]: e.target.value }))}
                className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm text-gray-900"
              />
            </label>
          ))}
        </div>
        <button
          onClick={saveBrand}
          disabled={busy}
          className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Guardar cuenta de la marca
        </button>
      </div>

      {/* Conclusiones / resumen ejecutivo */}
      <div className="space-y-3 rounded-xl border bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-600">Conclusiones / resumen ejecutivo</h2>
        <p className="text-xs text-gray-400">
          Texto que aparece arriba en el dashboard del cliente (además, hay highlights automáticos sacados de los datos).
        </p>
        <textarea
          value={conclusions}
          onChange={(e) => setConclusions(e.target.value)}
          rows={6}
          placeholder="Ej: La campaña always-on de mayo superó las metas de awareness, con foco en stories de creadoras chilenas…"
          className="w-full rounded-lg border px-3 py-2 text-sm"
        />
        <button
          onClick={saveConclusions}
          disabled={busy}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Guardar conclusiones
        </button>
      </div>

      <p className="text-xs text-gray-400">
        Tip: sube los PDFs arriba para la audiencia; usa los formularios para métricas de campaña y la cuenta de la marca.
      </p>
    </main>
  );
}
