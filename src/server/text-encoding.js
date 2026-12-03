// Text encodings of csv/txt files.
//
// The x2t build we use (CryptPad's) is compiled without ICU: it only decodes
// UTF-8 and silently drops or mangles anything else. So we decode the file
// here, with the browser's own tables, and always hand x2t UTF-8.
// TODO(phase 3): unnecessary once our own x2t is built with ICU.

// Encoding ids of the protocol (`codepage` in open commands): the position in
// c_oAscEncodings (sdkjs) / NSUnicodeConverter::Encodings (core).
const ENCODING_NAMES = [
  'ISO-8859-6', 'DOS-720', 'windows-1256', 'ISO-8859-4', 'ISO-8859-13', 'IBM775', 'windows-1257',
  'ISO-8859-14', 'ISO-8859-5', 'KOI8-R', 'KOI8-U', 'x-mac-cyrillic', 'IBM855', 'cp866', 'windows-1251',
  'IBM852', 'windows-1250', 'Big5', 'GB2312', 'ISO-8859-2', 'ISO-8859-7', 'IBM737', 'IBM869',
  'windows-1253', 'ISO-8859-8', 'DOS-862', 'windows-1255', 'Shift_JIS', 'KS_C_5601-1987', 'EUC-KR',
  'IBM861', 'IBM865', 'windows-874', 'ISO-8859-3', 'ISO-8859-9', 'IBM857', 'windows-1254', 'ISO-8859-1',
  'ISO-8859-15', 'IBM850', 'IBM858', 'IBM860', 'IBM863', 'IBM437', 'windows-1252', 'windows-1258',
  'UTF-8', 'UTF-7', 'UTF-16LE', 'UTF-16BE', 'UTF-32LE', 'UTF-32BE', 'EUC-JP',
];

export const ENCODING_UTF8 = ENCODING_NAMES.indexOf('UTF-8');

/**
 * Re-encodes text from one of the editor's encodings to UTF-8.
 * @param {Uint8Array} data
 * @param {number} encoding  id sent by the editor
 * @returns {Uint8Array | null}  null when the browser cannot decode it (old
 *   DOS code pages, UTF-7, UTF-32)
 */
export function toUtf8(data, encoding) {
  if (encoding === ENCODING_UTF8) return data;
  let decoder;
  try {
    decoder = new TextDecoder(ENCODING_NAMES[encoding]);
  } catch {
    return null;
  }
  return new TextEncoder().encode(decoder.decode(data));
}
