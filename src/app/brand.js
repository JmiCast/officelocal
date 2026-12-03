// Puts the brand (name, logo, landing texts) into the page.
//
// The brand is not part of this code: it lives in /brand as an HTML file of
// <template data-slot="..."> elements, each replacing the content of every
// element with the same `data-brand-slot`. Without it the page keeps its
// neutral defaults.
//
// That is how it works in development. A published page comes with its brand
// already written in (scripts/pages) and says so in <html data-brand="name">:
// nothing is fetched.

import { locale } from './i18n.js';

// One brand file per language: Spanish at the top, the others in a folder.
const BRAND_URL = locale === 'es' ? '/brand/portada.html' : `/brand/${locale}/portada.html`;

/** @returns {Promise<string | null>} the product name, if there is a brand */
export async function applyBrand() {
  const built = document.documentElement.dataset.brand;
  if (built) return built;

  let source;
  try {
    const response = await fetch(BRAND_URL);
    if (!response.ok) return null;
    source = await response.text();
  } catch {
    return null;
  }

  const brand = new DOMParser().parseFromString(source, 'text/html');
  for (const template of brand.querySelectorAll('template[data-slot]')) {
    for (const slot of document.querySelectorAll(`[data-brand-slot="${template.dataset.slot}"]`)) {
      slot.replaceChildren(document.importNode(template.content, true));
    }
  }
  return brand.querySelector('meta[name="application-name"]')?.content ?? null;
}
