# Arquitectura

```
┌─────────────────────────── VERCEL (un solo proyecto Next.js) ───────────────────────────┐
│                                                                                          │
│   VISTA INTERNA (/)              VISTA CLIENTE (/c/<token>)                               │
│   lista de campañas              KPIs + gráfico tendencia + tabla de creators            │
│        │                              │  (refresca cada 60s vía /api/campaign/<token>)   │
│        ▼                              ▼                                                   │
│   ┌──────────────────────── API ROUTES ────────────────────────┐                        │
│   │ /api/admin/campaigns   crear campaña + link secreto         │                        │
│   │ /api/auth/instagram    OAuth (conectar creator)             │                        │
│   │ /api/manual            ingesta manual / CSV                 │                        │
│   │ /api/campaign/[token]  datos para la vista de cliente       │                        │
│   │ /api/cron/poll  ◄──── Vercel Cron cada 15 min               │                        │
│   └──────────────────────────────┬──────────────────────────────┘                        │
└──────────────────────────────────┼───────────────────────────────────────────────────────┘
                                   │
                ┌──────────────────┼───────────────────┐
                ▼                  ▼                   ▼
        Instagram Graph API   Neon Postgres      Modash API
        (dato autenticado)    (histórico =       (descubrimiento /
                              serie de tiempo)    dato público)
```

## Decisiones clave
- **Una sola tabla de métricas** (`metric_snapshots`) con campo `source`. Conectado, manual y
  Modash conviven. Resuelve el "muy poca data": el histórico lo guardamos nosotros.
- **Link secreto por campaña** en vez de login: rápido para el cliente. El token es aleatorio
  (16 bytes). Si se filtra, se regenera la campaña. (Migrable a login en fase 2.)
- **Polling con Vercel Cron**, no servidor aparte: cero infra extra. Inserta un snapshot por
  ciclo → así se dibuja la tendencia.
- **Tokens cifrados** en la BD (AES-256-GCM).

## Flujo de datos de un creator conectado
1. Agencia crea creator y lo manda a `/api/auth/instagram?creatorId=X`.
2. Creator autoriza en Facebook → callback guarda token cifrado + `status=connected`.
3. Cada 15 min el cron lee followers + posts recientes + insights y guarda snapshots.
4. La vista del cliente agrega esos snapshots y se refresca sola.
