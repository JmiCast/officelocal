// Promise API over the x2t worker. Nothing here touches the network beyond
// loading x2t.js / x2t.wasm from our own origin.

const directoryUrl = (url) => new URL(url.replace(/\/?$/, '/'), location.href).href;

/**
 * @param {object} options
 * @param {string} options.x2tUrl         directory holding x2t.js and x2t.wasm
 * @param {string} options.onlyofficeUrl  directory holding sdkjs/ and fonts/ (fonts for pdf)
 */
export function createConverter({ x2tUrl, onlyofficeUrl }) {
  const urls = { x2tUrl: directoryUrl(x2tUrl), onlyofficeUrl: directoryUrl(onlyofficeUrl) };
  const pending = new Map();
  let worker = null;
  let lastId = 0;

  function getWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('./x2t.worker.js', import.meta.url));
    worker.onmessage = ({ data }) => {
      const job = pending.get(data.id);
      if (!job) return;
      pending.delete(data.id);
      if (data.ok) return job.resolve({ data: data.data, media: data.media });
      job.reject(Object.assign(new Error(data.error), { exitCode: data.exitCode, x2tLog: data.log }));
      // No exit code: x2t did not finish (a wasm trap, an abort). Its state is
      // unknown, so start a fresh one for the next job.
      if (data.exitCode === undefined) discardWorker('x2t crashed in an earlier conversion');
    };
    worker.onerror = (event) => discardWorker(`x2t worker crashed: ${event.message}`);
    return worker;
  }

  function discardWorker(reason) {
    worker?.terminate();
    worker = null;
    for (const job of pending.values()) job.reject(new Error(reason));
    pending.clear();
  }

  return {
    /**
     * Converts between office formats and the editor's internal one ('bin').
     * `params` are optional settings: codepage, delimiter, delimiterChar (csv/txt),
     * password, savePassword, lcid, jsonParams. A failed conversion rejects with
     * an Error carrying x2t's `exitCode`.
     * @param {{ data: Uint8Array, fromExt: string, toExt: string, media?: Record<string, Uint8Array>, params?: object }} job
     * @returns {Promise<{ data: Uint8Array, media: Record<string, Uint8Array> }>}
     */
    convert({ data, fromExt, toExt, media = {}, params = {} }) {
      return new Promise((resolve, reject) => {
        const id = ++lastId;
        pending.set(id, { resolve, reject });
        getWorker().postMessage({
          id,
          ...urls,
          input: { ext: fromExt.toLowerCase(), data },
          outputExt: toExt.toLowerCase(),
          media,
          params,
        });
      });
    },

    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}
