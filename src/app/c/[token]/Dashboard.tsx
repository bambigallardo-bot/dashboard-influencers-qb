"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { CampaignView } from "@/lib/queries";

function fmt(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-CL").format(n);
}

function money(n: number | null | undefined): string {
  if (!n) return "—";
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(n);
}

// "2026-05" -> "Mayo 2026"
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
function monthLabel(m: string): string {
  const [y, mo] = m.split("-");
  return `${MESES[+mo - 1] ?? mo} ${y}`;
}

const SOURCE_LABEL: Record<string, string> = {
  graph_api: "Conectado",
  manual: "Manual",
  modash: "Modash",
};

export default function Dashboard({ token, initial }: { token: string; initial: CampaignView }) {
  const [data, setData] = useState<CampaignView>(initial);
  const [updatedAt, setUpdatedAt] = useState<string>(initial.generatedAt);

  const [month, setMonth] = useState<string | null>(initial.selectedMonth);

  // Carga (mes seleccionado) + refresco "casi en vivo" cada 60s sin recargar.
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const qs = month ? `?month=${month}` : "";
        const res = await fetch(`/api/campaign/${token}${qs}`, { cache: "no-store" });
        if (res.ok && alive) {
          const fresh = (await res.json()) as CampaignView;
          setData(fresh);
          setUpdatedAt(fresh.generatedAt);
        }
      } catch {
        /* reintenta en el próximo tick */
      }
    };
    load();
    const id = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [token, month]);

  const { campaign, totals, creators, series, audience, availableMonths, brandAccount, content, formatBreakdown, pillarBreakdown, highlights, conclusions } = data;
  const totalFmtViews = formatBreakdown.reduce((s, f) => s + f.views, 0) || 1;
  const countryData = audience.countries.map((c) => ({ label: c.label, value: +(c.weight * 100).toFixed(1) }));
  const ageData = audience.ages.map((a) => ({ label: a.label, value: +(a.weight * 100).toFixed(1) }));
  const genderData = audience.genders.map((g) => ({ label: g.label, value: +(g.weight * 100).toFixed(1) }));
  const GENDER_COLORS = ["#ec4899", "#6366f1", "#9ca3af"];
  const hasAudience = audience.basedOnCreators > 0;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm uppercase tracking-wide text-indigo-600">{campaign.client ?? "Campaña"}</p>
          <h1 className="text-3xl font-bold">{campaign.name}</h1>
        </div>
        <div className="no-print flex items-center gap-3">
          {availableMonths.length > 0 && (
            <select
              value={month ?? ""}
              onChange={(e) => setMonth(e.target.value || null)}
              className="rounded-lg border bg-white px-3 py-1.5 text-sm shadow-sm"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => window.print()}
            className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white"
          >
            Descargar PDF
          </button>
          <p className="text-xs text-gray-400">
            Actualizado: {new Date(updatedAt).toLocaleString("es-CL")} · refresco 60s
          </p>
        </div>
      </header>

      {/* Resumen ejecutivo: highlights automáticos + conclusiones del equipo */}
      {(highlights.length > 0 || conclusions) && (
        <section className="mb-6 rounded-xl border border-indigo-100 bg-indigo-50/50 p-5">
          <h2 className="mb-3 font-semibold">Resumen ejecutivo</h2>
          {highlights.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
              {highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          )}
          {conclusions && <p className="mt-4 whitespace-pre-line text-sm text-gray-800">{conclusions}</p>}
        </section>
      )}

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Creators" value={fmt(totals.creators)} />
        <Kpi label="Seguidores" value={fmt(totals.followers)} />
        <Kpi label="Alcance" value={fmt(totals.reach)} />
        <Kpi label="Impresiones" value={fmt(totals.impressions)} />
        <Kpi label="Video views" value={fmt(totals.videoViews)} />
        <Kpi label="Interacciones" value={fmt(totals.interactions)} />
        <Kpi
          label="Engagement rate"
          value={totals.engagementRate != null ? `${totals.engagementRate.toFixed(2)}%` : "—"}
          sub="sobre alcance"
        />
        <Kpi
          label="EMV (valor generado)"
          value={money(totals.emv)}
          sub={totals.emvRoi ? `${totals.emvRoi.toFixed(1)}× la inversión` : undefined}
        />
      </section>

      {/* Cuenta de la marca en Instagram (ej. @qb_restaurant) */}
      {brandAccount && (
        <section className="mt-8 rounded-xl border-2 border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 font-semibold">
            Cuenta de la marca en Instagram{brandAccount.username ? ` — @${brandAccount.username}` : ""}
          </h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Seguidores" value={fmt(brandAccount.followers)} />
            <Kpi
              label="Crecimiento"
              value={brandAccount.followerGrowth != null ? `${brandAccount.followerGrowth > 0 ? "+" : ""}${fmt(brandAccount.followerGrowth)}` : "—"}
            />
            <Kpi label="Alcance" value={fmt(brandAccount.reach)} />
            <Kpi label="Visitas al perfil" value={fmt(brandAccount.profileViews)} />
            <Kpi label="Clics al sitio" value={fmt(brandAccount.websiteClicks)} />
            <Kpi label="Cuentas que interactúan" value={fmt(brandAccount.accountsEngaged)} />
          </div>
        </section>
      )}

      {/* Tendencia */}
      <section className="mt-8 rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="mb-4 font-semibold">Engagement diario (últimos 30 días)</h2>
        {series.length === 0 ? (
          <p className="py-12 text-center text-gray-400">Aún sin datos suficientes para graficar.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="date" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="likes" name="Likes" stroke="#6366f1" dot={false} />
              <Line type="monotone" dataKey="comments" name="Comentarios" stroke="#10b981" dot={false} />
              <Line type="monotone" dataKey="reach" name="Alcance" stroke="#f59e0b" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </section>

      {/* Audiencia combinada — el "data unida" que Modash no agrega */}
      <section className="mt-8">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-semibold">A quién llegó la campaña — audiencia combinada</h2>
          {hasAudience && (
            <span className="text-xs text-gray-400">
              ponderado por seguidores · {audience.basedOnCreators} creators con demografía
            </span>
          )}
        </div>

        {!hasAudience ? (
          <div className="rounded-xl border border-dashed bg-white p-8 text-center text-gray-400">
            Sin demografía cargada todavía. Carga el desglose por creator (export de Modash o
            manual) vía <code>/api/audience</code> para ver el público combinado.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* País */}
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-medium text-gray-600">Top países</h3>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={countryData} layout="vertical" margin={{ left: 20 }}>
                  <XAxis type="number" unit="%" fontSize={11} />
                  <YAxis type="category" dataKey="label" width={70} fontSize={11} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="value" fill="#6366f1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Edad */}
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-medium text-gray-600">Rangos de edad</h3>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={ageData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis unit="%" fontSize={11} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Género */}
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-medium text-gray-600">Género</h3>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={genderData} dataKey="value" nameKey="label" outerRadius={90} label={(d) => `${d.label} ${d.value}%`}>
                    {genderData.map((_, i) => (
                      <Cell key={i} fill={GENDER_COLORS[i % GENDER_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => `${v}%`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Data extra del PDF de Modash: intereses, marcas, ciudades, idiomas */}
        {hasAudience && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <RankList title="Intereses de la audiencia" rows={audience.interests} color="#6366f1" />
            <RankList title="Marcas afines" rows={audience.brands} color="#10b981" />
            <RankList title="Top ciudades" rows={audience.cities} color="#f59e0b" />
            <RankList title="Idiomas" rows={audience.languages} color="#8b5cf6" />
          </div>
        )}
      </section>

      {/* Creators */}
      <section className="mt-8">
        <h2 className="mb-4 font-semibold">Creators</h2>
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr>
                <th className="p-3">Creator</th>
                <th className="p-3">Fuente</th>
                <th className="p-3 text-right">Seguidores</th>
                <th className="p-3 text-right">Alcance</th>
                <th className="p-3 text-right">ER%</th>
                <th className="p-3 text-right">Likes</th>
                <th className="p-3 text-right">Coment.</th>
                <th className="p-3 text-right">Shares</th>
                <th className="p-3 text-right">Guard.</th>
                <th className="p-3 text-right">Inversión</th>
                <th className="p-3 text-right">EMV</th>
              </tr>
            </thead>
            <tbody>
              {creators.map((c) => (
                <tr key={c.creatorId} className="border-t">
                  <td className="p-3 font-medium">@{c.handle}</td>
                  <td className="p-3">
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">
                      {SOURCE_LABEL[c.source ?? ""] ?? "—"}
                    </span>
                  </td>
                  <td className="p-3 text-right">{fmt(c.followers)}</td>
                  <td className="p-3 text-right">{fmt(c.totalReach)}</td>
                  <td className="p-3 text-right">{c.engagementRate != null ? `${c.engagementRate.toFixed(2)}%` : "—"}</td>
                  <td className="p-3 text-right">{fmt(c.totalLikes)}</td>
                  <td className="p-3 text-right">{fmt(c.totalComments)}</td>
                  <td className="p-3 text-right">{fmt(c.totalShares)}</td>
                  <td className="p-3 text-right">{fmt(c.totalSaves)}</td>
                  <td className="p-3 text-right">{c.creatorCost ? money(c.creatorCost) : "Canje"}</td>
                  <td className="p-3 text-right">{money(c.emv)}</td>
                </tr>
              ))}
              {creators.length === 0 && (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-400">
                    Sin creators asignados a esta campaña todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Desglose por formato (Reels / Stories / Carrusel) */}
      {formatBreakdown.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 font-semibold">Desglose por formato</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <ul className="space-y-3">
                {formatBreakdown.map((f) => (
                  <li key={f.format} className="text-sm">
                    <div className="mb-1 flex justify-between">
                      <span className="font-medium">{f.format} <span className="text-gray-400">· {f.count} pzas.</span></span>
                      <span className="text-gray-500">{fmt(f.views)} views · {((f.views / totalFmtViews) * 100).toFixed(0)}%</span>
                    </div>
                    <div className="h-2 w-full rounded bg-gray-100">
                      <div className="h-2 rounded bg-indigo-500" style={{ width: `${(f.views / totalFmtViews) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            {pillarBreakdown.length > 0 && (
              <RankList
                title="Por pilar / concepto (views)"
                rows={pillarBreakdown.map((p) => ({ label: p.pillar, weight: p.views / totalFmtViews }))}
                color="#0ea5e9"
              />
            )}
          </div>
        </section>
      )}

      {/* Contenido de la campaña — pieza por pieza */}
      {content.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 font-semibold">Contenido de la campaña ({content.length} piezas)</h2>
          <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="p-3">Creator</th>
                  <th className="p-3">Formato</th>
                  <th className="p-3">Fecha</th>
                  <th className="p-3 text-right">Views</th>
                  <th className="p-3 text-right">Alcance</th>
                  <th className="p-3 text-right">Interacciones</th>
                  <th className="p-3">Pilar</th>
                  <th className="p-3">Link</th>
                </tr>
              </thead>
              <tbody>
                {content.map((it, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-3 font-medium">@{it.handle}</td>
                    <td className="p-3">{it.format}</td>
                    <td className="p-3">{it.postedAt ? new Date(it.postedAt).toLocaleDateString("es-CL") : "—"}</td>
                    <td className="p-3 text-right">{fmt(it.views)}</td>
                    <td className="p-3 text-right">{fmt(it.reach)}</td>
                    <td className="p-3 text-right">{fmt(it.interactions)}</td>
                    <td className="p-3">{it.pillar ?? "—"}</td>
                    <td className="p-3">
                      {it.permalink ? (
                        <a href={it.permalink} target="_blank" className="text-indigo-600 underline">ver</a>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Interacciones detalladas y balance de seguidores */}
      {(totals.stickerTaps > 0 || totals.replies > 0 || totals.followersGained > 0 || totals.followersLost > 0) && (
        <section className="mt-8">
          <h2 className="mb-4 font-semibold">Interacciones detalladas y seguidores</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <Kpi label="Sticker taps" value={fmt(totals.stickerTaps)} />
            <Kpi label="Respuestas (stories)" value={fmt(totals.replies)} />
            <Kpi label="Seguidores ganados" value={`+${fmt(totals.followersGained)}`} />
            <Kpi label="Seguidores perdidos" value={`-${fmt(totals.followersLost)}`} />
            <Kpi
              label="Balance neto"
              value={`${totals.followerNet >= 0 ? "+" : ""}${fmt(totals.followerNet)}`}
            />
          </div>
        </section>
      )}

      <footer className="mt-10 text-center text-xs text-gray-400">
        Grupo Copylab · datos combinados (conectado + manual + Modash)
      </footer>
    </main>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-xs font-medium text-emerald-600">{sub}</p>}
    </div>
  );
}

// Lista de barras horizontales para rankings (intereses, marcas, ciudades…).
function RankList({ title, rows, color }: { title: string; rows: { label: string; weight: number }[]; color: string }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.weight), 0.0001);
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-sm font-medium text-gray-600">{title}</h3>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="text-sm">
            <div className="mb-0.5 flex justify-between">
              <span className="truncate pr-2 text-gray-700">{r.label}</span>
              <span className="tabular-nums text-gray-500">{(r.weight * 100).toFixed(0)}%</span>
            </div>
            <div className="h-1.5 w-full rounded bg-gray-100">
              <div className="h-1.5 rounded" style={{ width: `${(r.weight / max) * 100}%`, background: color }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
