// Reads a brand: the site-wide file and one file per page. There is one per
// language of the site: brand/ in Spanish, brand/en/ in English.
//
//   portada.html      the home page, and what every page shares: the product
//                     name, the site's address (its canonical link, which for
//                     a language other than Spanish ends in its folder: /en/),
//                     `og:` tags and the JSON-LD description.
//   paginas/<x>.html  the page served at <home>/<x>/.
//
// Both are HTML: a <head> with the page's own <title> and description, and one
// <template data-slot="..."> per slot of the shell. A page falls back to the
// site's template for the slots it does not define.

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const first = (pattern, source) => pattern.exec(source)?.[1].trim() ?? null;
const meta = (name, source) => first(new RegExp(`<meta name="${name}" content="([^"]*)"`), source);

function parsePage(file) {
  // Comments may show markup as an example: it is not content.
  const source = file.replace(/<!--[\s\S]*?-->/g, '');
  const templates = {};
  for (const [, slot, content] of source.matchAll(/<template data-slot="([^"]+)">([\s\S]*?)<\/template>/g)) {
    templates[slot] = content.trim();
  }
  return {
    title: first(/<title>([\s\S]*?)<\/title>/, source),
    description: meta('description', source),
    // Which way of starting the page is about: open | word | cell | slide.
    focus: meta('focus', source),
    // A second address for the page that opens a new document of its `focus` at once.
    shortcut: meta('shortcut', source),
    templates,
  };
}

/** @returns {Promise<null | { name, origin, socialTags, jsonLd, home, pages }>} null without a brand */
export async function readBrand(brandDir) {
  let source;
  try {
    source = await readFile(join(brandDir, 'portada.html'), 'utf8');
  } catch {
    return null;
  }

  const canonical = first(/<link rel="canonical" href="([^"]*)"/, source);
  if (!canonical) throw new Error(`${brandDir}/portada.html needs <link rel="canonical" href="https://…/">: the address of the site`);
  const home = new URL(canonical).pathname;
  const jsonLd = first(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, source);

  const pages = [];
  const pagesDir = join(brandDir, 'paginas');
  const files = await readdir(pagesDir).catch(() => []);
  for (const file of files.filter((name) => name.endsWith('.html')).sort()) {
    const page = parsePage(await readFile(join(pagesDir, file), 'utf8'));
    if (!page.title || !page.description) throw new Error(`${pagesDir}/${file} needs a <title> and a description`);
    pages.push({ ...page, path: `${home}${file.replace(/\.html$/, '')}/` });
  }

  return {
    name: meta('application-name', source),
    origin: new URL(canonical).origin,
    // `og:` tags that are the same on every page (site name, locale, image).
    socialTags: [...source.matchAll(/<meta property="(og:[^"]+)" content="([^"]*)"/g)].map(([, property, content]) => ({ property, content })),
    jsonLd: jsonLd ? JSON.parse(jsonLd) : null,
    home: { ...parsePage(source), path: home },
    pages,
  };
}
