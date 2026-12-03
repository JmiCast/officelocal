# API del sitio

Un Worker de Cloudflare con una base de datos D1 que recibe, en
`officelocal.app/api/v1/*`, lo único que la web envía a su autor:

| Ruta | Qué llega | Cuándo |
|---|---|---|
| `usage` | Un contador: portada vista, documento nuevo o abierto (formato), guardado (formato), PDF (editor) | Sin preguntar |
| `error` | Un fallo de la aplicación: acción, formato y mensaje técnico | Sin preguntar |
| `rating` | :) :\| :( y, si se quiere, un comentario | Lo decide el usuario, al cerrar un documento |
| `report` | El texto del usuario y, si lo deja marcado, los datos técnicos que ve antes de enviar | Lo decide el usuario, desde el editor |

Nunca llega el documento, su nombre ni su contenido. No hay cookies ni
identificadores; la IP no se guarda y del navegador solo se guarda familia,
versión y sistema («Chrome 131 · macOS»). Los contadores son totales por día.
Valoraciones, reportes y errores se borran al año (365 días, tarea diaria).

Qué se acepta está en `src/events.js`; todo lo demás se rechaza. Solo se
admiten peticiones con `Origin` del propio sitio.

## Avisos

Si el Worker tiene los secretos `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`,
manda un mensaje por cada reporte, por cada valoración :( o con comentario y
por el primer error de cada tipo en el día.

## En local

```bash
docker compose -f compose.api.yaml up -d api
```

Queda en <http://localhost:8787> con una D1 local, y el servidor de desarrollo
(<http://localhost:8080>) le pasa `/api`. Consultar lo guardado:

```bash
docker exec -w /repo/worker onlineoffice-api-api-1 npx wrangler d1 execute DB --local --command "SELECT * FROM usage"
```

## Desplegar

Una vez: crear un token de API (permisos en `deploy/cloudflare.env.example`) y
dejarlo en `deploy/cloudflare.env`. Después:

```bash
scripts/deploy-api
```

La primera vez crea la base de datos y escribe su id en `wrangler.toml`. Los
secretos de Telegram se ponen en el panel de Cloudflare (Workers → officelocal-api
→ Settings → Variables and Secrets, como *Secret*); `wrangler deploy` no los toca.

Consultar producción:

```bash
docker compose -f compose.api.yaml run --rm --no-deps -e CLOUDFLARE_API_TOKEN -e CLOUDFLARE_ACCOUNT_ID api \
  sh -c 'npm ci >/dev/null && npx wrangler d1 execute DB --remote --command "SELECT * FROM reports ORDER BY id DESC LIMIT 20"'
```

TODO: una regla de *rate limiting* de Cloudflare sobre `/api/` (el plan gratuito
admite una) para frenar a quien envíe basura en bucle.
