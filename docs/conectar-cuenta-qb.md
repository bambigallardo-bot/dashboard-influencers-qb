# Conectar la cuenta de Instagram de la marca (ej. QB)

Para que la sección "Cuenta de la marca" se autollene (seguidores, alcance, visitas,
clics, cuentas que interactúan) desde la Graph API de Instagram. Dos rutas:

## Ruta RÁPIDA — ya tienes un token (recomendada si lo tienes)

Si tienes un **access token** de la cuenta IG de QB (con permiso `instagram_manage_insights`):

1. Guárdalo:
   ```bash
   curl -X POST "$URL/api/brand/set-token" \
     -H "Authorization: Bearer $ADMIN_SECRET" -H "Content-Type: application/json" \
     -d '{"campaignId":1,"token":"EAA...QB_TOKEN"}'
   # detecta solo el igUserId de QB; si no, pásalo: "igUserId":"178..."
   ```
2. Sincroniza (jala los datos y los guarda en el mes):
   ```bash
   curl -X POST "$URL/api/brand/sync" \
     -H "Authorization: Bearer $ADMIN_SECRET" -H "Content-Type: application/json" \
     -d '{"campaignId":1,"periodMonth":"2026-06"}'
   ```

### ¿Cómo consigo el token?
- En tu **app de Meta** (developers.facebook.com) o en el **Graph API Explorer**, genera un
  token de usuario con permisos: `instagram_basic`, `instagram_manage_insights`,
  `pages_show_list`, `pages_read_engagement`. La cuenta de QB debe ser **Business/Creator**
  vinculada a una página de Facebook que administres.

## Ruta COMPLETA — conectar por OAuth (botón)

1. Configura tu app de Meta en `.env` (`META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`).
   Ver [meta-app-setup.md](meta-app-setup.md).
2. El admin de QB entra a:
   ```
   $URL/api/brand/connect?campaignId=1
   ```
   Autoriza con la cuenta que administra el IG de QB. El token queda guardado (cifrado).
3. Sincroniza con `/api/brand/sync` (igual que arriba). Se puede automatizar con el cron.

## Notas
- El token se guarda **cifrado** (AES-GCM) en `campaigns.brand_token_enc`.
- Algunas métricas (accounts_engaged, website_clicks) dependen de la versión de la API y de
  que la cuenta las exponga; el sync guarda lo que esté disponible.
- Para producción con cualquier cuenta, Meta pide App Review de `instagram_manage_insights`.
  Para la cuenta propia de QB en modo desarrollo, basta con tener rol en la app.
