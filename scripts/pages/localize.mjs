// Writes the app shell in another language: what src/app/i18n.js does in the
// browser while developing, done once for the published pages. Same rules:
// a text is looked up as it is written in Spanish; translated are the text of
// the elements marked `data-i18n` (plain text only), every title, aria-label
// and placeholder, the page's <title> and description, and links to the home
// page lead to the one in that language.
//
// A text without translation stops the build: no page is published half done.

import { escapeHtml, replaceOnce } from './html.mjs';

/**
 * @param {string} html  the shell, in Spanish
 * @param {{ lang: string, path: string, messages: Record<string, string> }} locale
 */
export function localize(html, { lang, path, messages }) {
  const translate = (text) => {
    const key = text.trim().replace(/\s+/g, ' ');
    if (!(key in messages)) throw new Error(`no "${lang}" text for "${key}" (src/app/locale-${lang}.mjs)`);
    return escapeHtml(messages[key]);
  };

  // Every marked element must have been found: one that holds markup is not.
  const marked = /(<([a-z0-9]+)\b[^>]*\sdata-i18n(?:\s[^>]*)?>)([^<]*)(<\/\2>)/g;
  const found = [...html.matchAll(marked)].length;
  const expected = [...html.matchAll(/\sdata-i18n[\s>]/g)].length;
  if (found !== expected) throw new Error(`${expected - found} element(s) marked data-i18n hold more than plain text`);

  let result = html
    .replace(marked, (_, open, tag, text, close) => open + translate(text) + close)
    .replace(/\b(title|aria-label|placeholder)="([^"]*)"/g, (_, name, value) => `${name}="${translate(value)}"`)
    // Not the links that name a language (the language menu).
    .replace(/<a\b[^>]*>/g, (tag) => (tag.includes('hreflang') ? tag : tag.replace('href="/"', `href="${path}"`)));

  result = replaceOnce(result, /<title>([\s\S]*?)<\/title>/, `<title>${translate(/<title>([\s\S]*?)<\/title>/.exec(result)[1])}</title>`);
  const description = /<meta name="description" content="([^"]*)">/;
  result = replaceOnce(result, description, `<meta name="description" content="${translate(description.exec(result)[1])}">`);
  return replaceOnce(result, /<html lang="[^"]*"/, `<html lang="${lang}"`);
}
