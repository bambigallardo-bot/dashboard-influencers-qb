# Roadmap

## Fase 1 — MVP (este scaffold) ✅
- Modelo de datos multi-fuente (graph_api / manual / modash).
- Vista de cliente por link secreto (KPIs + tendencia + tabla), refresco 60s.
- Polling vía Vercel Cron.
- OAuth de Instagram + cifrado de tokens.
- Ingesta manual + CSV.
- Crear campañas vía API admin.

## Fase 2 — Robustez
- [ ] **Refresh automático de tokens** antes de los 60 días (cron diario) + marcar `token_expired`.
- [ ] **Stories** (expiran en 24h → capturarlas en cada ciclo y marcar `media_type=STORY`).
- [ ] **Webhooks de Instagram** para comentarios/menciones casi al instante (en vez de solo polling).
- [ ] Migraciones con Drizzle (`drizzle-kit generate`) en vez de `db:push`.
- [ ] Manejo de rate limits con backoff y cola.

## Fase 3 — Producto de cliente
- [ ] Login opcional por cliente (multi-tenant) además del link secreto.
- [ ] Marca blanca por cliente (logo, colores) en `/c/<token>`.
- [ ] Export a PDF / imagen del dashboard para reportes.
- [ ] Comparativa entre campañas y benchmark por creator.
- [ ] EMV y costo por creator (cargar tarifas) → ROI.

## Fase 4 — Descubrimiento (Módulo A completo)
- [ ] UI de búsqueda Modash (cuando se contrate la API) embebida en la vista interna.
- [ ] Guardar shortlists de prospección y convertir a creators de campaña.
- [ ] Calidad de audiencia / fake followers en la ficha del creator.

## Multiplataforma
- [ ] TikTok (Display API) y YouTube (Data API) — el schema ya tiene `platform`.
