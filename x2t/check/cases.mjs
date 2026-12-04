#!/usr/bin/env node
// What an x2t build reads and writes correctly, with characters inside and
// outside Latin-1. Used to compare builds (ours against CryptPad's):
//
//   node cases.mjs <folder with x2t.js and x2t.wasm>           every case, as a table
//   node cases.mjs <folder> <case name>                        one case, as JSON
//
// Each case runs in its own process: a conversion that aborts the wasm must
// not take the others with it.

import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { packageText } from '../../tests/helpers/package-text.js';
import { convert, loadX2t } from './x2t-node.mjs';

const FIXTURES = new URL('../../tests/fixtures/', import.meta.url);
const TEXT = 'José Ñandú € Łódź «cigüeña»';
const CELLS = ['José', 'Málaga', '€', 'Łódź'];
const CELLS_1252 = ['José', 'Málaga', '€'];

// Protocol codes: formats (AVS_OFFICESTUDIO_FILE_*) and positions in c_oAscEncodings.
const CANVAS = 0x2000, TXT = 0x45, CSV = 0x104;
const UTF8 = 46, WINDOWS_1252 = 44;
const COMMA = 4, SEMICOLON = 2;

const fixture = (name) => readFile(new URL(name, FIXTURES));
const has = (text, words) => [].concat(words).every((word) => text.includes(word));

// Opens `file` as the editor does (-> Editor.bin).
async function open(x2t, file, params) {
  const data = file.includes('/') ? await readFile(new URL(file, import.meta.url)) : await fixture(file);
  return convert(x2t, { data, from: file.split('.').pop(), to: 'bin', params: { formatTo: CANVAS, ...params } });
}
const save = (x2t, bin, to, params) => convert(x2t, { data: bin.data, media: bin.media, from: 'bin', to, params }).data;

// Reading: the file is opened and saved in the modern format, whose text is checked.
const reads = (file, modern, words, params) => async (x2t) =>
  has(packageText(Buffer.from(save(x2t, await open(x2t, file, params), modern))), words);

// Writing: a fixture is opened, saved as `ext`, opened again and saved in the modern format.
const writes = (file, ext, modern, words) => async (x2t) => {
  const saved = save(x2t, await open(x2t, file), ext);
  const again = convert(x2t, { data: saved, from: ext, to: 'bin', params: { formatTo: CANVAS } });
  return has(packageText(Buffer.from(save(x2t, again, modern))), words);
};

// Writing text: the bytes are decoded here. Node may come without the legacy
// encodings, and windows-1252 is Latin-1 but for 0x80-0x9F ("€" is 0x80).
const decode = (bytes, encoding) =>
  encoding === 'utf-8' ? new TextDecoder().decode(bytes) : Buffer.from(bytes).toString('latin1').replaceAll('\x80', '€');
const writesText = (file, ext, format, codepage, encoding, words) => async (x2t) => {
  const saved = save(x2t, await open(x2t, file), ext, { formatTo: format, codepage, delimiter: COMMA });
  return has(decode(saved, encoding), words);
};

const CASES = {
  'read doc': reads('acentos.doc', 'docx', TEXT),
  'read xls': reads('acentos.xls', 'xlsx', CELLS),
  'read ppt': reads('acentos.ppt', 'pptx', TEXT),
  'read rtf (Word escapes: \\\'e9)': reads('./word-accents.rtf', 'docx', 'José Ñandú € «cigüeña»'),
  'read txt UTF-8': reads('acentos.txt', 'docx', TEXT, { codepage: UTF8 }),
  'read csv UTF-8': reads('acentos.csv', 'xlsx', CELLS, { codepage: UTF8, delimiter: COMMA }),
  'read csv windows-1252': reads('acentos-1252.csv', 'xlsx', CELLS_1252, { codepage: WINDOWS_1252, delimiter: SEMICOLON }),

  // x2t writes txt in UTF-8 whatever the code page asked for.
  'write txt UTF-8': writesText('acentos.doc', 'txt', TXT, UTF8, 'utf-8', TEXT),
  'write csv UTF-8': writesText('acentos.xls', 'csv', CSV, UTF8, 'utf-8', CELLS),
  'write csv windows-1252': writesText('acentos.xls', 'csv', CSV, WINDOWS_1252, 'windows-1252', CELLS_1252),
  'write rtf': writes('acentos.doc', 'rtf', 'docx', TEXT),
  'write odt': writes('acentos.doc', 'odt', 'docx', TEXT),
  'write ods': writes('acentos.xls', 'ods', 'xlsx', CELLS),
  'write odp': writes('acentos.ppt', 'odp', 'pptx', TEXT),
  'write doc': writes('acentos.doc', 'doc', 'docx', TEXT),
  'write xls': writes('acentos.xls', 'xls', 'xlsx', CELLS),
  'write ppt': writes('acentos.ppt', 'ppt', 'pptx', TEXT),
  'write html': async (x2t) => has(new TextDecoder().decode(save(x2t, await open(x2t, 'acentos.doc'), 'html')), 'Ñandú'),
  'write epub': async (x2t) => save(x2t, await open(x2t, 'acentos.doc'), 'epub').length > 0,
  'write fb2': async (x2t) => has(new TextDecoder().decode(save(x2t, await open(x2t, 'acentos.doc'), 'fb2')), 'Ñandú'),
};

const [dir, only] = process.argv.slice(2);
if (!dir) throw new Error('usage: cases.mjs <folder with x2t.js and x2t.wasm> [case]');

if (only) {
  let result;
  try {
    result = (await CASES[only](await loadX2t(dir))) ? 'ok' : 'WRONG TEXT';
  } catch (error) {
    result = `FAILS: ${error.message}`;
  }
  console.log(JSON.stringify(result));
  process.exit(0);
}

for (const name of Object.keys(CASES)) {
  let result;
  try {
    const out = execFileSync(process.execPath, [fileURLToPath(import.meta.url), dir, name], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 });
    result = JSON.parse(out.toString().trim().split('\n').pop());
  } catch {
    result = 'CRASHES';
  }
  console.log(`${name.padEnd(34)} ${result}`);
}
