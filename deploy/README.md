# Despliegue

El sitio es una carpeta estática. `scripts/build` la deja en `dist/` y eso es
todo lo que se sube.

```bash
scripts/update     # vendor/ al día con versions.env
scripts/build      # monta dist/ (unos 450 MB, 2.300 ficheros)
```

Antes de subir, comprobar el resultado servido como lo servirá el hosting:

```bash
docker compose -f compose.dist.yaml up -d dist          # http://localhost:8081
docker compose -f compose.dist.yaml --profile test run --rm test
```

## Qué hay en `dist/`

| Ruta | Contenido | Caché |
|---|---|---|
| `/` (`index.html`, `sw.js`, `app/`, `server/`, `x2t/`…) | Nuestro código | `no-cache`: se revalida siempre |
| `/<página>/index.html` | Las páginas de `brand/paginas/` y sus accesos directos (`/word/`…), escritas por `scripts/pages` | `no-cache` |
| `/en/index.html` | La portada en inglés: la misma aplicación, traducida al construir (`brand/en/`) | `no-cache` |
| `/brand/` | Logotipo, estilos e iconos de la marca (los textos van ya dentro de cada página) | `no-cache` |
| `/robots.txt`, `/sitemap.xml` | Para los buscadores; el sitemap se genera con las páginas | `no-cache` |
| `/vendor-info.js` | Id y ruta de la versión de vendor publicada | `no-cache` |
| `/v/<id>/` | ONLYOFFICE y x2t, recortados (`dist-filter.txt`) | un año, `immutable` |

`<id>` son las versiones de `versions.env`. Al actualizar ONLYOFFICE cambia la
ruta, así que la caché larga nunca sirve nada viejo. Solo se publica una
versión cada vez: después de subir la nueva, la carpeta `/v/<id-anterior>/` se
puede borrar del hosting (un editor que siga abierto tira de la caché de su
navegador).

Las reglas de Apache están en `htaccess` (raíz) y `htaccess-vendor` (`/v/`);
`scripts/build` las copia a su sitio. Qué hacen y por qué está comentado en
cada fichero. La prueba `tests/specs/deploy.spec.js` las verifica.

## Subir

```bash
scripts/deploy     # sube dist/ por SFTP (lftp en contenedor); no borra nada en el servidor
```

Lee servidor, usuario y contraseña de `deploy/ionos.env` (fuera de git; plantilla
en `ionos.env.example`). Sube primero `/v/` y después la raíz, y solo lo que ha
cambiado. La clave del servidor se recuerda en `deploy/known_hosts`.

## IONOS (hosting compartido)

En producción desde el 3-dic-2026: `https://officelocal.app`, en un hosting
compartido, con una carpeta propia y un usuario SFTP limitado a ella.

- El dominio está registrado en Cloudflare y dado de alta en IONOS como
  **dominio externo** («Servidor DNS del proveedor de dominios»). IONOS pide un
  registro TXT `zone-ownership-verification-…` en la raíz para verificarlo y
  tarda un rato en listarlo; después se vincula a la carpeta con «Conectar con
  un espacio web».
- IONOS respeta nuestros `.htaccess` (`mod_headers`, `mod_rewrite`, `mod_mime`).
  Las reescrituras necesitan **`RewriteBase`**: sin él la ruta reescrita se
  resuelve contra el directorio físico y da 404 (así falló el wasm en brotli en
  el primer despliegue).
- **No hay HTTPS en el origen** para este dominio: el plan no incluye un
  certificado para él. Ver el modo SSL de Cloudflare abajo.
- IONOS tiene activo `mod_speling`: algunas rutas que no existen responden
  **300** (lista de «parecidos») en lugar de 404. Visto en `/v/<id>/.cache/`;
  no sirve contenido. TODO: probar `CheckSpelling Off` en `.htaccess` (si el
  hosting no lo permite devuelve 500, así que hay que probarlo con cuidado).
- `https://officelocal.app/v/<id>/onlyoffice/document_editor_service_worker.js`
  da 404, como debe.

Comprobación rápida tras subir (cambia el id):

```bash
curl -sI -H 'Accept-Encoding: br' https://officelocal.app/v/ID/x2t/x2t.wasm | grep -i -E 'content-(encoding|type|length)|cache-control|cf-cache'
```

Debe salir `content-encoding: br`, `content-type: application/wasm`, unos 7 MB
y `cache-control: public, max-age=31536000, immutable`.

Las pruebas de humo se pueden lanzar contra producción (necesita la imagen de
pruebas ya construida):

```bash
docker run --rm --dns 1.1.1.1 --ipc host -e BASE_URL=https://officelocal.app -e TARGET=dist \
  -v "$PWD/tests:/repo/tests" -v onlineoffice-dist_test-node-modules:/repo/tests/node_modules \
  -w /repo/tests onlineoffice-dist-test npx playwright test deploy roundtrip shell offline pdf
```

## Cloudflare (plan gratuito)

Lo que hay configurado en la zona `officelocal.app`:

- DNS con proxy: `A` y `AAAA` de la raíz y de `www` hacia el servidor de IONOS,
  más el TXT de verificación (sin proxy).
- SSL en modo **Flexible**: cifrado entre navegador y Cloudflare, HTTP entre
  Cloudflare e IONOS. Con «Full» da error 525 porque el origen no tiene
  certificado para el dominio. Por ese tramo solo viajan los ficheros públicos
  del sitio. TODO: certificado en el origen y volver a «Full (strict)».
- **Browser Cache TTL: «Respect Existing Headers»**. Con el valor por defecto
  (4 horas) Cloudflare sustituye nuestro `no-cache` por `max-age=14400` y un
  despliegue tardaría horas en llegar a los navegadores.
- **Regla de caché** «Vendor versionado (/v/)»: URI completo con comodín
  `https://*officelocal.app/v/*`, «Eligible for cache», TTL según la cabecera
  del origen. Hace falta porque Cloudflare solo cachea por extensión y ni las
  fuentes (sin extensión) ni `.wasm` están en su lista. Comprobado: fuentes y
  wasm dan `cf-cache-status: HIT` y el wasm sigue llegando en brotli, sin
  recomprimir.
- Nuestro código (`no-cache`) no necesita regla: se revalida contra el origen.
- No se inyecta nada en el HTML (comprobado). Mantener **desactivado** todo lo
  que inyecte o reescriba: Rocket Loader, Email Obfuscation, Web Analytics /
  Browser Insights (mete un script de otro origen: rompe la promesa de
  privacidad y la CSP lo bloquearía igualmente) y Automatic HTTPS Rewrites.
- Sin revisar: «Always Use HTTPS» (`.app` está en la lista HSTS de los
  navegadores, así que nunca piden HTTP, pero conviene activarlo).

## Privacidad

La CSP de `htaccess` (`default-src 'self' blob: data:`) hace que el navegador
bloquee cualquier petición a otro origen, también desde el editor. Es la
garantía fuerte; las pruebas de humo comprueban además que ninguna petición
sale del origen. Si se añade algo que cargue de fuera, falla en ambos sitios.
