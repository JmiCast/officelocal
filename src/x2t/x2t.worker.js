// Runs x2t (the ONLYOFFICE converter, compiled to WebAssembly) off the main thread.
//
// Classic worker on purpose: Emscripten's x2t.js is a plain script that expects
// a global `Module` and is loaded with importScripts().
//
// Protocol (see x2t-client.js):
//   -> { id, x2tUrl, onlyofficeUrl, input: {ext, data}, outputExt, media: {name: Uint8Array}, params }
//   <- { id, ok: true, data, media } | { id, ok: false, error, exitCode, log }
// `exitCode` is x2t's; without it the failure was a crash and the worker
// should not be used again.

importScripts(new URL('pdf-fonts.js', self.location.href).href);

let modulePromise = null;
let jobCount = 0;
const log = [];

function loadX2t(x2tUrl) {
  modulePromise ??= new Promise((resolve, reject) => {
    self.Module = {
      // We instantiate the wasm ourselves: CryptPad's build overwrites
      // Module.locateFile and would look for x2t.wasm next to this worker.
      instantiateWasm(imports, onInstance) {
        WebAssembly.instantiateStreaming(fetch(new URL('x2t.wasm', x2tUrl)), imports)
          .then(({ instance, module }) => onInstance(instance, module))
          .catch(reject);
        return {};
      },
      print: (line) => log.push(line),
      printErr: (line) => log.push(line),
      onRuntimeInitialized: () => resolve(self.Module),
      onAbort: (reason) => reject(new Error(`x2t aborted: ${reason}`)),
    };
    try {
      importScripts(new URL('x2t.js', x2tUrl).href);
    } catch (error) {
      reject(error);
    }
  });
  return modulePromise;
}

const escapeXml = (value) =>
  String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

// Optional conversion settings -> TaskQueueDataConvert fields (same names the
// official server writes in FileConverter/sources/converter.js).
const PARAM_FIELDS = {
  formatTo: 'm_nFormatTo',
  codepage: 'm_nCsvTxtEncoding',
  delimiter: 'm_nCsvDelimiter',
  delimiterChar: 'm_nCsvDelimiterChar',
  password: 'm_sPassword',
  savePassword: 'm_sSavePassword',
  lcid: 'm_nLcid',
  jsonParams: 'm_sJsonParams',
  fontDir: 'm_sFontDir',
};

function taskXml({ from, to, params }) {
  const extra = Object.entries(PARAM_FIELDS)
    .filter(([key]) => params[key] !== undefined && params[key] !== null)
    .map(([key, field]) => `<${field}>${escapeXml(params[key])}</${field}>`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<TaskQueueDataConvert xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
<m_sFileFrom>${from}</m_sFileFrom>
<m_sFileTo>${to}</m_sFileTo>
<m_bIsNoBase64>${params.noBase64 === true}</m_bIsNoBase64>
${extra}
</TaskQueueDataConvert>`;
}

function listFiles(FS, dir) {
  if (!FS.analyzePath(dir).exists) return [];
  return FS.readdir(dir).filter((name) => name !== '.' && name !== '..');
}

function removeTree(FS, dir) {
  for (const name of listFiles(FS, dir)) {
    const path = `${dir}/${name}`;
    if (FS.isDir(FS.stat(path).mode)) removeTree(FS, path);
    else FS.unlink(path);
  }
  FS.rmdir(dir);
}

// The editor's internal format is always a file called Editor.bin with its
// images in a sibling media/ directory; x2t expects exactly that layout.
const fileName = (ext) => (ext === 'bin' ? 'Editor.bin' : `document.${ext}`);

async function convert({ x2tUrl, onlyofficeUrl, input, outputExt, media = {}, params = {} }) {
  const x2t = await loadX2t(x2tUrl);
  const { FS } = x2t;
  // For a pdf the input is not a document but what to draw, as raw bytes.
  if (outputExt === 'pdf') {
    params = { ...params, noBase64: true, fontDir: await self.PdfFonts.prepare(FS, input.data, onlyofficeUrl) };
  }
  const dir = `/job${++jobCount}`;
  const from = `${dir}/${fileName(input.ext)}`;
  const to = `${dir}/out/${fileName(outputExt)}`;
  // Images live next to whichever side is the Editor.bin.
  const mediaIn = `${dir}/media`;
  const mediaOut = `${dir}/out/media`;

  FS.mkdir(dir);
  FS.mkdir(`${dir}/out`);
  FS.mkdir(mediaIn);
  try {
    FS.writeFile(from, input.data);
    for (const [name, data] of Object.entries(media)) FS.writeFile(`${mediaIn}/${name}`, data);
    FS.writeFile(`${dir}/task.xml`, taskXml({ from, to, params }));

    log.length = 0;
    const exitCode = x2t.ccall('main1', 'number', ['string'], [`${dir}/task.xml`]);
    if (exitCode !== 0 || !FS.analyzePath(to).exists) {
      const error = new Error(`x2t failed converting ${input.ext} to ${outputExt} (exit code ${exitCode})`);
      throw Object.assign(error, { exitCode });
    }

    const outMedia = {};
    for (const name of listFiles(FS, mediaOut)) outMedia[name] = FS.readFile(`${mediaOut}/${name}`);
    return { data: FS.readFile(to), media: outMedia };
  } finally {
    removeTree(FS, dir);
  }
}

self.onmessage = async ({ data: job }) => {
  try {
    const result = await convert(job);
    const transfer = [result.data.buffer, ...Object.values(result.media).map((m) => m.buffer)];
    self.postMessage({ id: job.id, ok: true, ...result }, transfer);
  } catch (error) {
    self.postMessage({ id: job.id, ok: false, error: String(error?.message ?? error), exitCode: error?.exitCode, log: log.slice(-50) });
  }
};
