// The pages scripts/pages writes into dist/: the shell with the brand in it,
// one per page of brand/paginas. Only runs against a build:
//   docker compose -f compose.dist.yaml --profile test run --rm test
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';

test.skip(process.env.TARGET !== 'dist', 'needs dist/, where the pages are built');

const first = (pattern, html) => pattern.exec(html)?.[1] ?? null;

// The sitemap is the list of pages; their addresses are those of the public
// site, so only the path is kept.
async function sitemapPaths(request) {
  const xml = await (await request.get('/sitemap.xml')).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => new URL(loc).pathname);
}

test('every page in the sitemap is complete for a search engine', async ({ request }) => {
  const paths = await sitemapPaths(request);
  expect(paths).toContain('/');
  expect(paths.length).toBeGreaterThan(10);

  const titles = new Set();
  const descriptions = new Set();
  for (const path of paths) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();

    const title = first(/<title>([^<]+)<\/title>/, html);
    const description = first(/<meta name="description" content="([^"]+)"/, html);
    expect(title, path).toContain('OfficeLocal');
    expect(description?.length, `${path} description`).toBeGreaterThan(80);
    expect(description.length, `${path} description`).toBeLessThan(175);
    titles.add(title);
    descriptions.add(description);

    expect(new URL(first(/<link rel="canonical" href="([^"]+)"/, html)).pathname, path).toBe(path);
    expect(new URL(first(/<meta property="og:url" content="([^"]+)"/, html)).pathname, path).toBe(path);
    expect(first(/<meta property="og:image" content="([^"]+)"/, html), path).toMatch(/^https:\/\/.+\/brand\/og\.png$/);
    expect(html.match(/<h1[\s>]/g), `${path} h1`).toHaveLength(1);
    // The texts are in the page itself, not fetched by the app.
    expect(html, path).toContain('class="faq"');
    expect(html, path).toMatch(/<html[^>]* data-brand="OfficeLocal"/);

    const data = JSON.parse(first(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, html));
    expect(data['@type'], path).toBe('WebApplication');
    expect(new URL(data.url).pathname, path).toBe(path);
  }
  // No two pages compete for the same search.
  expect(titles.size).toBe(paths.length);
  expect(descriptions.size).toBe(paths.length);
});

test('links between pages lead somewhere and the sources of the pages are not published', async ({ request }) => {
  const linked = new Set();
  for (const path of await sitemapPaths(request)) {
    const html = await (await request.get(path)).text();
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)) linked.add(href);
  }
  expect(linked.size).toBeGreaterThan(10);
  for (const href of linked) expect((await request.get(href)).status(), href).toBe(200);

  expect((await request.get('/brand/og.png')).status()).toBe(200);
  expect((await request.get('/brand/portada.html')).status()).toBe(404);
  expect((await request.get('/brand/paginas/word-online.html')).status()).toBe(404);
  expect((await request.get('/robots.txt')).status()).toBe(200);
});

test('the English home page is published translated and paired with the Spanish one', async ({ request }) => {
  const english = await (await request.get('/en/')).text();
  expect(english).toMatch(/<html lang="en"/);
  // Written into the page: nothing is left for the browser to translate.
  expect(english).toContain('>Open a file<');
  expect(english).toContain('title="Close the document"');
  expect(english).not.toContain('Abrir un archivo');
  expect(english).not.toContain('Guardar');
  expect(english).toMatch(/<a class="brand" href="\/en\/"/);

  const spanish = await (await request.get('/')).text();
  for (const html of [english, spanish]) {
    expect(new URL(first(/<link rel="alternate" hreflang="es" href="([^"]+)"/, html)).pathname).toBe('/');
    expect(new URL(first(/<link rel="alternate" hreflang="en" href="([^"]+)"/, html)).pathname).toBe('/en/');
  }
  // A page that exists in one language only has no alternates.
  expect(await (await request.get('/word-online/')).text()).not.toContain('rel="alternate"');
  // The sources of the English pages are not published either.
  expect((await request.get('/brand/en/portada.html')).status()).toBe(404);
});

test('a page works as the app and keeps its own title', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto({ path: '/excel-online/' });
  const title = await page.title();
  expect(title).toContain('Excel');
  await expect(page.locator('.hero h1')).toContainText('Excel');
  // The way of starting the page is about comes first.
  expect(await page.locator('.card-cell').evaluate((card) => getComputedStyle(card).order)).toBe('-1');
  await page.screenshot({ path: 'test-results/shots/pagina-excel.png', fullPage: true });

  await bench.create('cell');
  await expect(page).toHaveTitle(/^Hoja de cálculo\.xlsx — OfficeLocal$/);
  await bench.close();
  await expect(page).toHaveTitle(title);
});

test('a shortcut opens a new document at once', async ({ page, request }) => {
  const html = await (await request.get('/word/')).text();
  expect(new URL(first(/<link rel="canonical" href="([^"]+)"/, html)).pathname).toBe('/word-online/');
  expect(await sitemapPaths(request)).not.toContain('/word/');

  const bench = new Bench(page);
  await bench.goto({ path: '/word/' });
  // The landing page is never shown on the way.
  await expect(page.locator('#home')).toBeHidden();
  await bench.ready();
  await expect(page.locator('#doc-name')).toHaveText('Documento.docx');

  await bench.close();
  await expect(page.locator('.hero h1')).toContainText('Word');
  await expect(page.locator('.hero h1')).toBeVisible();
});
