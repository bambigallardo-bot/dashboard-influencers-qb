# Dashboard de Influencers

Dashboard de performance de campañas de influencers en **(casi) tiempo real**, pensado para
mostrarle a clientes. Stack 100% desplegable en **Vercel**.

- **Frontend + API** → Next.js (App Router, TypeScript)
- **Base de datos** → Postgres en [Neon](https://neon.tech) (serverless, integra nativo con Vercel)
- **Polling** → Vercel Cron pega a `/api/cron/poll` cada 15 min
- **Acceso de cliente** → link secreto por campaña: `/c/<shareToken>` (sin login)

## Las 3 fuentes de datos (todas en la misma serie de tiempo)

| Fuente | De dónde | Frescura | Para qué |
|---|---|---|---|
| `graph_api` | Instagram Graph API (creator conecta su cuenta vía OAuth) | Casi en vivo (likes/comments); alcance ~cada hora | Performance real de campaña |
| `manual` | Lo que el creator te manda y rellenas (formulario / CSV) | Cuando lo cargas | Creators que no conectan, backfill |
| `modash` | Modash Discovery/Raw API (dato público) | Periódica | Descubrimiento, calidad de audiencia |

> **Sobre "tiempo real":** Meta actualiza alcance/impresiones ~cada hora y tiene rate limits.
> El dashboard es casi-en-vivo para engagement de feed y horario para alcance. Igual es
> mucho más fresco y profundo que el snapshot que da Modash.

## Puesta en marcha (local)

```bash
cd dashboard-influencers
npm install
cp .env.example .env        # y completa las variables
npm run db:push             # crea las tablas en Neon
npm run dev                 # http://localhost:3000
```

Genera la clave de cifrado de tokens:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Deploy a Vercel

1. Sube el repo a GitHub e impórtalo en Vercel.
2. Crea un Postgres en Neon y pega `DATABASE_URL` en las env vars de Vercel.
3. Carga el resto de variables de `.env.example` en Vercel (Project → Settings → Environment Variables).
4. El `vercel.json` ya define el cron cada 15 min.
   ⚠️ El cron sub-diario requiere plan **Vercel Pro**; en Hobby solo corre 1×/día.
5. Configura `CRON_SECRET` en Vercel para proteger el endpoint del cron.

## Crear una campaña (genera el link del cliente)

```bash
curl -X POST "$PUBLIC_BASE_URL/api/admin/campaigns" \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"name":"QB Always-On","client":"QB","creators":["handle_1","handle_2"]}'
# -> devuelve clientUrl: /c/<shareToken>
```

## Conectar un creator (dato automático)

Manda al creator a:
```
$PUBLIC_BASE_URL/api/auth/instagram?creatorId=<id>
```
Requiere que tenga cuenta IG **Business/Creator** vinculada a una página de Facebook.
Ver [docs/meta-app-setup.md](docs/meta-app-setup.md).

## Cargar métricas manuales (lo que el creator te envía)

```bash
# CSV (ver plantilla en data/plantilla_metricas_manual.csv)
curl -X POST "$PUBLIC_BASE_URL/api/manual" \
  -H "Content-Type: text/csv" --data-binary @data/plantilla_metricas_manual.csv

# o JSON
curl -X POST "$PUBLIC_BASE_URL/api/manual" -H "Content-Type: application/json" \
  -d '{"handle":"creator_x","followers":125000,"likes":3200,"comments":180,"reach":48000}'
```

## Estructura

```
src/
├── db/schema.ts          modelo de datos (creators, ig_accounts, campaigns, posts, metric_snapshots)
├── lib/instagram.ts      cliente Graph API + OAuth
├── lib/modash.ts         cliente Modash (demo si no hay API key)
├── lib/crypto.ts         cifrado de tokens (AES-256-GCM)
├── lib/queries.ts        consultas de la vista de cliente
└── app/
    ├── page.tsx                      home interno (lista de campañas)
    ├── c/[token]/                    vista del cliente (KPIs + gráficos + tabla)
    └── api/
        ├── cron/poll                 polling de cuentas conectadas (Vercel Cron)
        ├── manual                    ingesta manual / CSV
        ├── auth/instagram[+callback] OAuth de Meta
        ├── campaign/[token]          datos JSON (refresco vivo del front)
        └── admin/campaigns           crear campaña + asignar creators
```

Ver [docs/roadmap.md](docs/roadmap.md) para fases siguientes.
