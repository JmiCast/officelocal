# OfficeLocal

Editor de documentos, hojas de cálculo y presentaciones que funciona **entero
en el navegador**. Es una web estática: no hay servidor de documentos y ningún
fichero sale de tu equipo.

Está basado en [ONLYOFFICE Docs](https://github.com/ONLYOFFICE/DocumentServer),
que se usa **sin modificar**. Lo propio de este proyecto es la capa que hace
creer al editor que habla con un servidor y que convierte los ficheros en local
con x2t compilado a WebAssembly.

> Proyecto independiente, sin afiliación ni respaldo de Ascensio System SIA.
> ONLYOFFICE es una marca de sus respectivos titulares.

## Estado

En producción en <https://officelocal.app>. Funciona con el editor oficial sin
modificar y sin servidor:

- Crear, abrir, editar y guardar documentos, hojas de cálculo y presentaciones
  (`.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`).
- Abrir `.doc`, `.xls`, `.ppt`, `.csv` y `.txt` (se guardan en el formato moderno).
- Exportar a PDF.
- Guardar sobre el propio fichero en los navegadores con File System Access
  API (Chrome, Edge); en el resto, descarga.
- Uso sin conexión de lo que ya se haya abierto una vez, e instalación como aplicación.

### Limitaciones conocidas

Casi todas vienen del x2t que se usa hoy, el que compila CryptPad, que no lleva
ICU. Compilar uno propio es el siguiente paso.

- `.csv` y `.txt` se abren, pero se guardan como `.xlsx` y `.docx`: al
  escribirlos x2t pierde los caracteres que no caben en un byte.
- `.rtf` no se ofrece: los acentos de los RTF de Word se pierden al leer.
- No se escriben `.doc`, `.xls`, `.ppt`, `.html`, `.epub` ni PDF/A.
- Pegar o insertar imágenes por URL no está implementado.
- Probado sobre todo en Chromium. Firefox y Safari no tienen File System
  Access API: descargan el fichero en lugar de sobrescribirlo.

## Desarrollo

Solo hace falta Docker. Nada se instala en el equipo.

Descargar ONLYOFFICE y x2t en la versión fijada en `versions.env` (unos 610 MB
de descarga la primera vez; queda en `vendor/`, que no se sube al repositorio):

```bash
scripts/update
```

Levantar el servidor local en <http://localhost:8080>:

```bash
docker compose up -d web
```

Levantar también el API (contadores, valoraciones y reportes; opcional, sin él
la web funciona igual y sus pruebas se saltan):

```bash
docker compose -f compose.api.yaml up -d api
```

Pasar las pruebas de humo:

```bash
docker compose --profile test run --rm test
```

Construir la carpeta que se sube al hosting y probarla tal como se servirá
(detalles en [deploy/README.md](deploy/README.md)):

```bash
scripts/build
```

```bash
docker compose -f compose.dist.yaml --profile test run --rm test
```

### Páginas y marca

La aplicación es una sola página (`src/index.html`) con huecos (`data-brand-slot`)
que rellena la marca de `brand/`: `portada.html` es la portada y lo común a todo
el sitio, y cada `paginas/<nombre>.html` es una página más, servida en
`/<nombre>/`, con su título, su descripción y sus textos. Todas son la aplicación
completa: se puede abrir o crear un documento desde cualquiera.

En desarrollo no se construye nada: `src/app/brand.js` rellena los huecos en el
navegador y solo existe la portada. Al construir, `scripts/pages` escribe cada
página ya rellena en `dist/` (con su enlace canónico, etiquetas Open Graph y
JSON-LD) y genera `sitemap.xml`. Una página con `<meta name="shortcut">` tiene
además una segunda dirección que abre un documento nuevo sin pasar por ella
(por ejemplo `/word/`), pensada para guardarla en favoritos. Las pruebas de esas
páginas (`tests/specs/pages.spec.js`) solo corren contra `dist/`.

Sin `brand/`, se publica la aplicación tal cual, con sus textos neutros.

### Idiomas

La aplicación está escrita en español y traducida al inglés, que se sirve bajo
`/en/` (el idioma lo decide la dirección). Cada texto es su propia clave: en el
código se pide con `t('Guardar')` y en `src/index.html` se traducen los elementos
marcados con `data-i18n` (solo texto) y todos los `title`, `aria-label` y
`placeholder`. Las traducciones están en `src/app/locale-en.mjs`, y el editor de
ONLYOFFICE se abre en el mismo idioma.

En desarrollo, `src/app/i18n.js` traduce la página en el navegador; al construir,
`scripts/pages/localize.mjs` aplica las mismas reglas y deja `dist/en/` ya
traducido, con la marca de `brand/en/` y enlaces `hreflang` entre las páginas que
existen en los dos idiomas. Si a un texto marcado le falta traducción, la
construcción falla.

### Actualizar ONLYOFFICE

1. Cambiar `ONLYOFFICE_VERSION` (y `X2T_WASM_VERSION` si procede) en `versions.env`.
2. `scripts/update`
3. Pasar las pruebas de humo.

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/sw.js` | Service worker: la frontera de red del servidor emulado |
| `src/server/` | El servidor de documentos emulado (protocolo del editor, en la página) |
| `src/editor-frame/` | Sustituto local del cliente socket.io que carga el editor |
| `src/x2t/` | Conversor x2t (WebAssembly) en un Web Worker |
| `src/app/` | Portada, barra del editor, ficheros del usuario y arranque del editor con la API pública `DocsAPI` |
| `deploy/` | `.htaccess` para el hosting, recorte de vendor y notas de despliegue |
| `worker/` | API del sitio: contadores, valoraciones y reportes (Cloudflare Worker + D1) |
| `tests/` | Pruebas de humo (Playwright en contenedor) |
| `brand/` | Marca y textos de la portada y de las demás páginas (derechos reservados, ver `brand/AVISO.md`) |
| `scripts/` | Descarga y actualización de los binarios de terceros, construcción de `dist/` y de sus páginas (`scripts/pages/`) |
| `docker/` | Contenedores de desarrollo, herramientas y pruebas |
| `tests/` | Pruebas de humo con Playwright |
| `patches/` | Parches sobre ONLYOFFICE. Vacío a propósito |
| `deploy/` | Configuración para el hosting |
| `vendor/` | ONLYOFFICE y x2t descargados (no versionado) |

## Privacidad

Los documentos no salen del navegador. Sin analítica de terceros, sin CDNs
externos y sin peticiones a otros dominios: la CSP del sitio lo impide. Las
funciones de ONLYOFFICE que llaman fuera (complementos de IA, comprobación de
actualizaciones, etc.) están desactivadas.

Lo único que la web envía es a su propio dominio (`/api`): contadores de uso
anónimos, los fallos de la aplicación, y las valoraciones y reportes que el
usuario decida mandar. Nunca el documento ni su nombre. Detalle en
[worker/README.md](worker/README.md).

## Licencia

El código es [AGPL-3.0](LICENSE). Las atribuciones de terceros están en
[NOTICE](NOTICE). La marca y los textos de `brand/` no forman parte de esa
licencia.
