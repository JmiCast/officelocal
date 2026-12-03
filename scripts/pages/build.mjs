#!/usr/bin/env node
// Builds the pages of the site: the app shell (src/index.html) with the brand
// (brand/) written into it, once per page of the brand.
//
//   node scripts/pages/build.mjs <src> <brand> <dist>
//
//   <dist>/index.html            the home page
//   <dist>/<page>/index.html     one per brand/paginas/<page>.html
//   <dist>/<shortcut>/index.html the same page, opening a new document at once
//   <dist>/sitemap.xml
//
// In development nothing is built: the shell fills its slots in the browser
// (src/app/brand.js) and only the home page exists. Without a brand the shell
// is published as it is.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readBrand } from './brand.mjs';
import { writeHead } from './head.mjs';
import { fillSlot, setRootAttributes } from './html.mjs';

const [srcDir, brandDir, distDir] = process.argv.slice(2);
if (!distDir) throw new Error('usage: build.mjs <src> <brand> <dist>');

const EDITORS = ['word', 'cell', 'slide']; // as in src/app/file-types.js

const brand = await readBrand(brandDir);
if (!brand) {
  console.log('no brand: the shell is published as it is');
  process.exit(0);
}

const shell = await readFile(join(srcDir, 'index.html'), 'utf8');
// The link to the source the AGPL asks for, also for who reads without JavaScript.
const sourceUrl = /SOURCE_URL = '([^']+)'/.exec(await readFile(join(srcDir, 'config.js'), 'utf8'))?.[1];

function render(page, { start = null, canonicalPath = page.path } = {}) {
  let html = shell;
  for (const [slot, content] of Object.entries({ ...brand.home.templates, ...page.templates })) {
    html = fillSlot(html, slot, content);
  }
  if (sourceUrl) html = html.replaceAll('<a data-source-link', `<a href="${sourceUrl}" data-source-link`);
  html = setRootAttributes(html, { 'data-brand': brand.name, 'data-focus': page.focus, 'data-start': start });
  return writeHead(html, page, brand, canonicalPath);
}

async function write(path, html) {
  await mkdir(join(distDir, path), { recursive: true });
  await writeFile(join(distDir, path, 'index.html'), html);
}

const pages = [brand.home, ...brand.pages];
const written = new Set();
for (const page of pages) {
  await write(page.path, render(page));
  written.add(page.path);
  if (!page.shortcut) continue;
  if (!EDITORS.includes(page.focus)) throw new Error(`${page.path}: a shortcut needs <meta name="focus"> to be one of ${EDITORS}`);
  // Same content as the page it belongs to, which is the one to index.
  await write(page.shortcut, render(page, { start: page.focus, canonicalPath: page.path }));
  written.add(page.shortcut);
}

// Every link between pages must lead somewhere.
for (const page of pages) {
  for (const [, href] of Object.values(page.templates).join('\n').matchAll(/href="(\/[^"]*\/)"/g)) {
    if (!written.has(href)) throw new Error(`${page.path} links to ${href}, which is not a page`);
  }
}

const urls = pages.map((page) => `  <url><loc>${brand.origin}${page.path}</loc></url>`).join('\n');
await writeFile(
  join(distDir, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
);

console.log(`${written.size} pages (${pages.length} in the sitemap)`);
