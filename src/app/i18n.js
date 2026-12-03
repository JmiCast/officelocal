// The language of the page: Spanish, which the shell is written in, or English
// for the pages under /en/.
//
// A text is its own key. `t('Guardar')` in the code and, in index.html, the
// text of every element marked `data-i18n` and every title, aria-label and
// placeholder are looked up as they are written in Spanish (locale-en.mjs).
// Marked elements hold plain text only. Links to the home page (href="/") lead
// to the one in the language of the page.
//
// In development the page is translated here, in the browser. A published page
// comes translated (scripts/pages/localize.mjs applies the same rules) and
// says so in <html lang>.

import en from './locale-en.mjs';

const MESSAGES = { en };
const HOME = { es: '/', en: '/en/' };
const ATTRIBUTES = ['title', 'aria-label', 'placeholder'];

/** 'es' | 'en' */
export const locale = location.pathname.startsWith(HOME.en) ? 'en' : 'es';

function lookup(text) {
  const messages = MESSAGES[locale];
  const key = text.trim().replace(/\s+/g, ' ');
  if (!messages || !key) return text;
  if (key in messages) return messages[key];
  console.warn(`i18n: no "${locale}" text for "${key}"`);
  return text;
}

/** The text in the language of the page; `values` fill its `{name}` gaps. */
export const t = (text, values = {}) => lookup(text).replace(/\{(\w+)\}/g, (_, name) => values[name]);

/** Translates the shell in place. Nothing to do on a page already in its language. */
export function translatePage() {
  const root = document.documentElement;
  if (root.lang === locale) return;
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = lookup(element.textContent);
  for (const name of ATTRIBUTES) {
    for (const element of document.querySelectorAll(`[${name}]`)) element.setAttribute(name, lookup(element.getAttribute(name)));
  }
  document.title = lookup(document.title);
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = lookup(description.content);
  for (const link of document.querySelectorAll('a[href="/"]:not([hreflang])')) link.setAttribute('href', HOME[locale]);
  root.lang = locale;
}
