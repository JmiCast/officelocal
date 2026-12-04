// Runs an x2t build (x2t.js + x2t.wasm in a folder) in Node, one conversion
// per call. For checking a build without a browser: see cases.mjs.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

/** @returns {Promise<object>} the Emscripten module of the x2t in `dir` */
export function loadX2t(dir) {
  const folder = resolve(dir);
  return new Promise((ready, reject) => {
    const log = [];
    // x2t.js is a classic script: it takes a global `Module` and, in Node,
    // expects the globals of a CommonJS module.
    globalThis.require = createRequire(import.meta.url);
    globalThis.__dirname = folder;
    globalThis.__filename = join(folder, 'x2t.js');
    globalThis.Module = {
      wasmBinary: readFileSync(join(folder, 'x2t.wasm')),
      print: (line) => log.push(line),
      printErr: (line) => log.push(line),
      onRuntimeInitialized() { ready(Object.assign(globalThis.Module, { log })); },
      onAbort: (reason) => reject(new Error(`x2t aborted: ${reason}`)),
    };
    runInThisContext(readFileSync(globalThis.__filename, 'utf8'), { filename: globalThis.__filename });
  });
}

const PARAM_FIELDS = { formatTo: 'm_nFormatTo', codepage: 'm_nCsvTxtEncoding', delimiter: 'm_nCsvDelimiter' };
const fileName = (ext) => (ext === 'bin' ? 'Editor.bin' : `document.${ext}`);
let jobs = 0;

/**
 * Same task file as src/x2t/x2t.worker.js writes.
 * @returns {{ data: Uint8Array, media: Record<string, Uint8Array> }}
 */
export function convert(x2t, { data, from, to, media = {}, params = {} }) {
  const { FS } = x2t;
  const dir = `/job${++jobs}`;
  const input = `${dir}/${fileName(from)}`;
  const output = `${dir}/out/${fileName(to)}`;
  FS.mkdir(dir);
  FS.mkdir(`${dir}/out`);
  FS.mkdir(`${dir}/media`);
  FS.writeFile(input, data);
  for (const [name, bytes] of Object.entries(media)) FS.writeFile(`${dir}/media/${name}`, bytes);

  const extra = Object.entries(PARAM_FIELDS)
    .filter(([key]) => params[key] != null)
    .map(([key, field]) => `<${field}>${params[key]}</${field}>`)
    .join('\n');
  FS.writeFile(`${dir}/task.xml`, `<?xml version="1.0" encoding="utf-8"?>
<TaskQueueDataConvert xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
<m_sFileFrom>${input}</m_sFileFrom>
<m_sFileTo>${output}</m_sFileTo>
<m_bIsNoBase64>false</m_bIsNoBase64>
${extra}
</TaskQueueDataConvert>`);

  const exitCode = x2t.ccall('main1', 'number', ['string'], [`${dir}/task.xml`]);
  if (exitCode !== 0 || !FS.analyzePath(output).exists) throw new Error(`x2t exit code ${exitCode} (${from} -> ${to})`);

  const outMedia = {};
  const mediaDir = `${dir}/out/media`;
  if (FS.analyzePath(mediaDir).exists) {
    for (const name of FS.readdir(mediaDir)) {
      if (name !== '.' && name !== '..') outMedia[name] = FS.readFile(`${mediaDir}/${name}`);
    }
  }
  return { data: FS.readFile(output), media: outMedia };
}
