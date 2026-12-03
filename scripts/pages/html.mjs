// String-level edits of the app shell (src/index.html). No HTML parser: the
// shell is ours and small, and each helper fails loudly when the markup is not
// what it expects instead of producing a broken page.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => ESCAPES[char]);

/**
 * Replaces the content of every element marked `data-brand-slot="<name>"`:
 * there must be one at least, and it must not contain another element of its
 * own tag.
 */
export function fillSlot(html, name, content) {
  const opening = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bdata-brand-slot="${name}"[^>]*>`, 'g');
  let result = '';
  let last = 0;
  for (const match of html.matchAll(opening)) {
    const [tag, tagName] = match;
    const start = match.index + tag.length;
    const closing = `</${tagName}>`;
    const end = html.indexOf(closing, start);
    if (end < 0) throw new Error(`slot "${name}": <${tagName}> is never closed`);
    if (new RegExp(`<${tagName}\\b`).test(html.slice(start, end))) {
      throw new Error(`slot "${name}": a <${tagName}> inside the slot's <${tagName}> is not supported`);
    }
    result += html.slice(last, start) + content;
    last = end;
  }
  if (last === 0) throw new Error(`the shell has no slot "${name}"`);
  return result + html.slice(last);
}

/** Replaces the one element matched by `pattern` (it must be there). */
export function replaceOnce(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`the shell has no ${pattern}`);
  return html.replace(pattern, () => replacement);
}

/** Adds attributes to the <html> tag. Empty values are left out. */
export function setRootAttributes(html, attributes) {
  const text = Object.entries(attributes)
    .filter(([, value]) => value)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join('');
  return replaceOnce(html, /<html\b([^>]*)>/, `<html${/<html\b([^>]*)>/.exec(html)[1]}${text}>`);
}

/** Inserts markup just before </head>. */
export const appendToHead = (html, markup) => replaceOnce(html, /<\/head>/, `${markup}</head>`);
