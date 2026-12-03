// File format codes of the ONLYOFFICE protocol (AVS_OFFICESTUDIO_FILE_*), as
// sent by the editor in `outputformat`.
//
// Only what our x2t build writes correctly; any other format the editor asks
// for is answered with a conversion error. Left out on purpose:
// - txt (0x45) and csv (0x104): written one byte per character, so "€" or
//   typographic quotes are lost. TODO(phase 3): add back with an x2t that has ICU.
// - doc, xls, ppt, html, fb2: x2t fails. epub: it aborts the whole wasm.

const FORMAT_EXTENSIONS = {
  0x0041: 'docx',
  0x0043: 'odt',
  0x0044: 'rtf',
  0x004c: 'dotx',
  0x004f: 'ott',
  0x0081: 'pptx',
  0x0083: 'odp',
  0x0084: 'ppsx',
  0x0087: 'potx',
  0x008a: 'otp',
  0x0101: 'xlsx',
  0x0103: 'ods',
  0x0106: 'xltx',
  0x010a: 'ots',
  0x0201: 'pdf',
};

// "The editor's internal binary, whatever the document type".
export const FORMAT_CANVAS = 0x2000;

/** @returns {string | undefined} */
export const extensionForFormat = (code) => FORMAT_EXTENSIONS[code];

const MIME_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  html: 'text/html',
  csv: 'text/csv',
};

export const mimeForExtension = (ext) => MIME_TYPES[ext?.toLowerCase()] ?? 'application/octet-stream';

const IMAGE_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

export const extensionForImageType = (mime) => IMAGE_EXTENSIONS[mime?.split(';')[0].trim()];
