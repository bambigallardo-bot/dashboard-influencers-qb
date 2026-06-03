# Configurar la app de Meta (Instagram Graph API)

El Módulo B (dato autenticado) necesita una app de Meta para que los creators conecten
su cuenta. Es **gratis**, pero tiene fricciones que conviene conocer antes.

## Requisitos del creator
- Cuenta de Instagram **Business** o **Creator** (no personal).
- Vinculada a una **página de Facebook** (aunque sea una página vacía).

## Pasos
1. Entra a https://developers.facebook.com/ → **My Apps** → **Create App** → tipo **Business**.
2. Agrega el producto **Instagram** (Graph API) y **Facebook Login**.
3. En Facebook Login → Settings, agrega la **Valid OAuth Redirect URI**:
   ```
   https://TU-DOMINIO.vercel.app/api/auth/instagram/callback
   ```
4. Copia **App ID** y **App Secret** → van en `META_APP_ID` / `META_APP_SECRET`.
5. Permisos que pedimos (ya configurados en `src/lib/instagram.ts`):
   - `instagram_basic`
   - `instagram_manage_insights`  ← métricas que solo ve el dueño (reach, saves…)
   - `pages_show_list`, `pages_read_engagement`
   - `business_management`

## App Review (importante)
- En **modo desarrollo**, la app solo funciona con usuarios con rol (admin/dev/tester)
  agregados en la app. Sirve para probar con tus cuentas y 1-2 creators piloto **sin review**.
- Para usarla con **cualquier creator** (producción), Meta exige pasar **App Review** de los
  permisos `instagram_manage_insights` etc. Puede tomar **semanas** — empezar temprano.

## Límites / "tiempo real"
- Rate limits por usuario/app: el poller corre cada 15 min y topea cuentas por ciclo
  (`POLL_MAX_ACCOUNTS_PER_CYCLE`) para no pasarse.
- `reach` / `impressions` los actualiza Meta ~cada hora; `like_count` / `comments_count`
  cambian casi al instante.
- Los tokens largos duran ~60 días → hay que refrescarlos (ver roadmap).

## Tokens
- Guardamos el token **cifrado** (AES-256-GCM, `src/lib/crypto.ts`) en `ig_accounts`.
- Nunca se loguea ni se expone en respuestas.
