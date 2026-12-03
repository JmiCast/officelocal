// What a search engine or a link preview reads of a page: title, description,
// canonical address, Open Graph tags and the JSON-LD description of the app.

import { appendToHead, escapeHtml, replaceOnce } from './html.mjs';

const absolute = (url, origin) => new URL(url, origin).href;

/**
 * @param {string} html  the shell
 * @param {object} page  { title, description, path }
 * @param {object} brand  see brand.mjs
 * @param {string} canonicalPath  the address search engines should keep for this page
 * @param {{ lang: string, path: string }[]} alternates  the same page in each language, itself included
 */
export function writeHead(html, page, brand, canonicalPath = page.path, alternates = []) {
  const url = brand.origin + canonicalPath;
  let result = html;
  if (page.title) result = replaceOnce(result, /<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  if (page.description) {
    result = replaceOnce(result, /<meta name="description"[^>]*>/, `<meta name="description" content="${escapeHtml(page.description)}">`);
  }

  const tags = [
    `<link rel="canonical" href="${url}">`,
    ...alternates.map(({ lang, path }) => `<link rel="alternate" hreflang="${lang}" href="${brand.origin}${path}">`),
    brand.name && `<meta name="application-name" content="${escapeHtml(brand.name)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${url}">`,
    page.title && `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    page.description && `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    ...brand.socialTags.map(({ property, content }) => {
      const value = property === 'og:image' ? absolute(content, brand.origin) : content;
      return `<meta property="${property}" content="${escapeHtml(value)}">`;
    }),
    brand.socialTags.some(({ property }) => property === 'og:image') && '<meta name="twitter:card" content="summary_large_image">',
    brand.jsonLd && `<script type="application/ld+json">${jsonLd(page, brand, url)}</script>`,
  ];
  return appendToHead(result, tags.filter(Boolean).map((tag) => `  ${tag}\n`).join(''));
}

// The brand describes the application once; each page adds its own address
// and description. `<` is escaped so the text can never close the script.
function jsonLd(page, brand, url) {
  const data = { ...brand.jsonLd, url, ...(page.description && { description: page.description }) };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
