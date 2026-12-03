// Fonts for PDF export. Classic script: x2t.worker.js loads it with importScripts().
//
// To write a PDF, x2t embeds the fonts the document uses and reads them from a
// directory, scanning every file in it. The editor's catalogue is 150 MB, so we
// give x2t only the families named in the data to convert, taken on demand
// from the same web fonts the editor uses (vendor/onlyoffice/fonts).
'use strict';

self.PdfFonts = (() => {
  const FONT_DIR = '/fonts';

  // ONLYOFFICE stores its web fonts with the first 32 bytes XORed with this key
  // (allfontsgen writes them, CFontFileLoader in sdkjs reads them).
  const FONT_KEY = [0xa0, 0x66, 0xd6, 0x20, 0x14, 0x96, 0x47, 0xfa, 0x95, 0x69, 0xb8, 0x50, 0xb0, 0x41, 0x49, 0x48];

  // Used when the data names no font we know, so that x2t never ends up with
  // an empty font list (it crashes when it has to draw text with none).
  const FALLBACK_FAMILIES = ['Liberation Sans', 'Arial'];

  let catalogPromise = null;
  const written = new Set(); // font file ids already in x2t's file system

  // AllFonts.js is a script of `window["__x"] = [...]` assignments; we read the
  // two arrays we need as data instead of running it.
  function arrayIn(source, name) {
    const match = source.match(new RegExp(`window\\["${name}"\\]\\s*=\\s*(\\[[\\s\\S]*?\\]);`));
    if (!match) throw new Error(`AllFonts.js has no ${name}`);
    return JSON.parse(match[1]);
  }

  function loadCatalog(onlyofficeUrl) {
    catalogPromise ??= (async () => {
      const response = await fetch(new URL('sdkjs/common/AllFonts.js', onlyofficeUrl));
      if (!response.ok) throw new Error(`could not load the font catalogue (${response.status})`);
      const source = await response.text();
      const files = arrayIn(source, '__fonts_files');
      // Each entry: [family, regular, face, italic, face, bold, face, boldItalic, face];
      // the odd positions index `files`, -1 when the style does not exist.
      const families = new Map();
      for (const info of arrayIn(source, '__fonts_infos')) {
        const ids = [info[1], info[3], info[5], info[7]].filter((index) => index >= 0).map((index) => files[index]);
        families.set(info[0], ids);
      }
      const lengths = [...families.keys()].map((family) => family.length);
      return { families, minLength: Math.min(...lengths), maxLength: Math.max(...lengths) };
    })();
    return catalogPromise;
  }

  // The data is a stream of drawing commands in which strings are written as a
  // 16-bit length followed by UTF-16LE. Rather than parse the commands, look at
  // every offset for a string that is exactly the name of a family.
  function familiesIn(stream, { families, minLength, maxLength }) {
    const found = new Set();
    for (let i = 0; i + 2 <= stream.length; i++) {
      const length = stream[i] | (stream[i + 1] << 8);
      const end = i + 2 + 2 * length;
      if (length < minLength || length > maxLength || end > stream.length) continue;
      let text = '';
      for (let k = i + 2; k < end; k += 2) text += String.fromCharCode(stream[k] | (stream[k + 1] << 8));
      if (families.has(text)) found.add(text);
    }
    return found;
  }

  async function fetchFont(onlyofficeUrl, id) {
    const response = await fetch(new URL(`fonts/${id}`, onlyofficeUrl));
    if (!response.ok) throw new Error(`could not load font ${id} (${response.status})`);
    const font = new Uint8Array(await response.arrayBuffer());
    for (let i = 0; i < Math.min(32, font.length); i++) font[i] ^= FONT_KEY[i % 16];
    return font;
  }

  return {
    /**
     * Puts in x2t's file system the fonts `stream` needs.
     * @returns {Promise<string>} the directory to give x2t as font directory
     */
    async prepare(FS, stream, onlyofficeUrl) {
      const catalog = await loadCatalog(onlyofficeUrl);
      const used = familiesIn(stream, catalog);
      if (used.size === 0) FALLBACK_FAMILIES.filter((family) => catalog.families.has(family)).forEach((family) => used.add(family));

      const ids = new Set([...used].flatMap((family) => catalog.families.get(family)));
      const missing = [...ids].filter((id) => !written.has(id));
      const fonts = await Promise.all(missing.map((id) => fetchFont(onlyofficeUrl, id)));

      if (!FS.analyzePath(FONT_DIR).exists) FS.mkdir(FONT_DIR);
      missing.forEach((id, index) => {
        FS.writeFile(`${FONT_DIR}/${id}`, fonts[index]);
        written.add(id);
      });
      return FONT_DIR;
    },
  };
})();
