import { desc } from "drizzle-orm";

import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

// Home interno (de agencia): lista de campañas con su link secreto de cliente.
export default async function Home() {
  let campaigns: { id: number; name: string; client: string | null; shareToken: string; status: string }[] = [];
  let dbError: string | null = null;
  try {
    campaigns = await db
      .select({
        id: schema.campaigns.id,
        name: schema.campaigns.name,
        client: schema.campaigns.client,
        shareToken: schema.campaigns.shareToken,
        status: schema.campaigns.status,
      })
      .from(schema.campaigns)
      .orderBy(desc(schema.campaigns.createdAt));
  } catch (e: any) {
    dbError = String(e?.message ?? e);
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">Dashboard de Influencers — interno</h1>
      <p className="mt-2 text-gray-600">
        Campañas activas. Cada una tiene un link secreto que le compartes al cliente.
      </p>

      {dbError && (
        <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          Base de datos no conectada todavía. Configura <code>DATABASE_URL</code> y corre{" "}
          <code>npm run db:push</code>. Detalle: {dbError}
        </div>
      )}

      <ul className="mt-6 space-y-3">
        {campaigns.map((c) => (
          <li key={c.id} className="rounded-lg border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-gray-500">{c.client ?? "—"} · {c.status}</p>
              </div>
              <a className="text-indigo-600 underline" href={`/c/${c.shareToken}`} target="_blank">
                Ver dashboard de cliente →
              </a>
            </div>
            <p className="mt-2 text-xs text-gray-400">link: /c/{c.shareToken}</p>
          </li>
        ))}
        {!dbError && campaigns.length === 0 && (
          <li className="rounded-lg border border-dashed p-6 text-center text-gray-500">
            No hay campañas todavía. Crea una con el script de seed (ver README).
          </li>
        )}
      </ul>
    </main>
  );
}
