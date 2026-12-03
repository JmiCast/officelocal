#!/usr/bin/env node
// Builds the pages of the site: the app shell (src/index.html) with the brand
// (brand/) written into it, once per page of the brand and in each language.
//
//   node scripts/pages/build.mjs <src> <brand> <dist>
//
//   <dist>/index.html            the home page
//   <dist>/<page>/index.html     one per brand/paginas/<page>.html
//   <dist>/<shortcut>/index.html the same page, opening a new document at once
//   <dist>/en/…                  the same in English: the shell translated
//                                (localize.mjs) with the brand of brand/en/
//   <dist>/sitemap.xml
//
// In development nothing is built: the shell translates itself and fills its
// slots in the browser (src/app/i18n.js, brand.js), and only the home pages
// exist. Without a brand the shell is published as it is, in each language.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readBrand } from './brand.mjs';
import { writeHead } from './head.mjs';
import { fillSlot, setRootAttributes } from './html.mjs';
import { localize } from './localize.mjs';

const [srcDir, brandDir, distDir] = process.argv.slice(2);
if (!distDir) throw new Error('usage: build.mjs <src> <brand> <dist>');

const EDITORS = ['word', 'cell', 'slide']; // as in src/app/file-types.js
// As in src/app/i18n.js: the shell is written in the first one.
const LOCALES = [
  { lang: 'es', path: '/', brandDir },
  { lang: 'en', path: '/en/', brandDir: join(brandDir, 'en') },
];

const source = await readFile(join(srcDir, 'index.html'), 'utf8');
// The link to the source the AGPL asks for, also for who reads without JavaScript.
const sourceUrl = /SOURCE_URL = '([^']+)'/.exec(await readFile(join(srcDir, 'config.js'), 'utf8'))?.[1];

async function write(path, html) {
  await mkdir(join(distDir, path), { recursive: true });
  await writeFile(join(distDir, path, 'index.html'), html);
}

// One site per language: its shell and, if there is one, its brand.
const sites = [];
for (const locale of LOCALES) {
  let shell = source;
  if (locale !== LOCALES[0]) {
    const { default: messages } = await import(pathToFileURL(join(srcDir, 'app', `locale-${locale.lang}.mjs`)));
    shell = localize(source, { ...locale, messages });
  }
  const brand = await readBrand(locale.brandDir);
  if (brand && brand.home.path !== locale.path) {
    throw new Error(`${locale.brandDir}/portada.html: its canonical link must end in ${locale.path}`);
  }
  if (brand) sites.push({ ...locale, shell, brand, pages: [brand.home, ...brand.pages] });
  else if (locale === LOCALES[0]) console.log(`no brand in "${locale.lang}": the shell is published as it is`);
  else await write(locale.path, shell);
}

// The same page in the other languages: the one at the same place of each site.
function alternates(site, page) {
  const place = page.path.slice(site.path.length);
  const same = sites.filter((other) => other.pages.some(({ path }) => path === other.path + place));
  return same.length > 1 ? same.map((other) => ({ lang: other.lang, path: other.path + place })) : [];
}

function render(site, page, { start = null, canonicalPath = page.path } = {}) {
  const { brand } = site;
  let html = site.shell;
  for (const [slot, content] of Object.entries({ ...brand.home.templates, ...page.templates })) {
    html = fillSlot(html, slot, content);
  }
  if (sourceUrl) html = html.replaceAll('<a data-source-link', `<a href="${sourceUrl}" data-source-link`);
  html = setRootAttributes(html, { 'data-brand': brand.name, 'data-focus': page.focus, 'data-start': start });
  return writeHead(html, page, brand, canonicalPath, alternates(site, page));
}

const written = new Set();
for (const site of sites) {
  for (const page of site.pages) {
    await write(page.path, render(site, page));
    written.add(page.path);
    if (!page.shortcut) continue;
    if (!EDITORS.includes(page.focus)) throw new Error(`${page.path}: a shortcut needs <meta name="focus"> to be one of ${EDITORS}`);
    // Same content as the page it belongs to, which is the one to index.
    await write(page.shortcut, render(site, page, { start: page.focus, canonicalPath: page.path }));
    written.add(page.shortcut);
  }
}

// Every link between pages must lead somewhere.
const pages = sites.flatMap((site) => site.pages.map((page) => ({ ...page, origin: site.brand.origin })));
for (const page of pages) {
  for (const [, href] of Object.values(page.templates).join('\n').matchAll(/href="(\/[^"]*\/)"/g)) {
    if (!written.has(href)) throw new Error(`${page.path} links to ${href}, which is not a page`);
  }
}

if (pages.length) {
  const urls = pages.map((page) => `  <url><loc>${page.origin}${page.path}</loc></url>`).join('\n');
  await writeFile(
    join(distDir, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
}

console.log(`${written.size} pages (${pages.length} in the sitemap)`);
