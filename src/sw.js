// Service worker. It does two jobs.
//
// A. The network boundary of the emulated Document Server. The ONLYOFFICE
//    client is served untouched; two things only are rerouted:
//      1. Its socket.io client library is answered with our local transport
//         (editor-frame/socket.io-shim.js), so no socket leaves the browser.
//      2. Requests to server endpoints (/downloadas, /upload, /cache/files)
//         are forwarded to the page that owns the document (src/server/),
//         which answers them from memory.
//
// B. Working offline, with two caches:
//      - `app`: our own code. Network first, so a deployment is picked up at
//        once; the cache only answers when there is no network.
//      - `vendor-<id>`: ONLYOFFICE and x2t, filled as files are used. They are
//        served under /v/<id>/, the id naming their version, so they never
//        change: cache first. A deployment of our code leaves this cache
//        alone, and an editor that is open keeps its engine.
//
// Classic script (no modules) to work in every browser that has service workers.

importScripts('/vendor-info.js'); // self.VENDOR = { id, url }

const SOCKET_IO = /\/web-apps\/vendor\/socketio\/socket\.io\.min\.js$/;
const SERVER_ENDPOINT = /^(.*\/)(downloadas|upload|cache\/files)\/([^/]+)(?:\/(.*))?$/;
// Static trees of the client: nothing below them is ever a server endpoint.
const STATIC_TREE = /\/(web-apps|sdkjs|sdkjs-plugins|fonts|dictionaries)\//;

const VENDOR_PATH = /^\/v\/([^/]+)\//;
const CLIENT_SCRIPT = /\/web-apps\/apps\/.*\.js$/;
const APP_CACHE = 'app';
const VENDOR_CACHE_PREFIX = 'vendor-';

// What the landing page needs to start without a network. The offline smoke
// test fails if a file is missing here. Brand files are optional.
const APP_SHELL = [
  '/',
  '/app.css',
  '/config.js',
  '/vendor-info.js',
  '/app/main.js',
  '/app/brand.js',
  '/app/editor-host.js',
  '/app/file-access.js',
  '/app/file-types.js',
  '/app/i18n.js',
  '/app/locale-en.mjs',
  '/app/service-worker.js',
  '/app/theme.js',
  '/app/telemetry.js',
  '/app/report.js',
  '/app/rating.js',
  '/app/workspace.js',
  '/server/doc-session.js',
  '/server/formats.js',
  '/server/text-encoding.js',
  '/server/wire.js',
  '/x2t/x2t-client.js',
  '/x2t/x2t.worker.js',
  '/x2t/pdf-fonts.js',
  '/editor-frame/socket.io-shim.js',
  '/editor-frame/editor.css',
  '/brand/portada.html',
  '/brand/marca.css',
  '/brand/logo.svg',
  '/brand/manifest.webmanifest',
];

// Conversions of big documents can take a while.
const REPLY_TIMEOUT_MS = 5 * 60 * 1000;

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The site's API (app/telemetry.js) always goes to the network.
  if (url.pathname.startsWith('/api/')) return;

  if (SOCKET_IO.test(url.pathname)) {
    event.respondWith(appFile(new Request(new URL('editor-frame/socket.io-shim.js', self.registration.scope))));
    return;
  }

  const endpoint = SERVER_ENDPOINT.exec(url.pathname);
  if (endpoint && !STATIC_TREE.test(endpoint[1])) {
    event.respondWith(forwardToDocServer(request, url, endpoint));
    return;
  }

  if (request.method !== 'GET') return;
  // Development only: the unversioned alias of the vendor tree is not cached.
  if (url.pathname.startsWith('/vendor/')) return;

  const vendor = VENDOR_PATH.exec(url.pathname);
  if (vendor) {
    const response = vendorFile(event, url, vendor[1]);
    event.respondWith(CLIENT_SCRIPT.test(url.pathname) ? inRequestOrder(response) : response);
    return;
  }

  if (request.mode === 'navigate') event.waitUntil(pruneVendorCaches());
  event.respondWith(appFile(request));
});

// ---------------------------------------------------------------- offline

async function precacheShell() {
  const cache = await caches.open(APP_CACHE);
  // One by one: a missing optional file must not stop the others.
  await Promise.allSettled(APP_SHELL.map((path) => cache.add(new Request(path, { cache: 'reload' }))));
}

async function appFile(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw error;
  }
}

// A vendor tree never changes under its id, so the path alone is the key
// (the client adds cache-busting queries to some requests) and a 404 is as
// final as a 200: both are remembered.
async function vendorFile(event, url, id) {
  const cache = await caches.open(VENDOR_CACHE_PREFIX + id);
  const key = url.origin + url.pathname;
  const cached = await cache.match(key);
  if (cached) return cached;

  const response = await fetch(event.request);
  // Stored on the side: the answer does not wait for the write.
  if (response.status === 200 || response.status === 404) event.waitUntil(cache.put(key, response.clone()));
  return response;
}

// Since 9.4 the ONLYOFFICE client comes as hundreds of separate modules, and
// some use a base class without declaring it as a dependency: they only work
// if the scripts run in the order RequireJS asked for them. Whole answers are
// handed over one after another, in the order of the requests (the downloads
// themselves still run in parallel).
let lastScript = Promise.resolve();

function inRequestOrder(pending) {
  const whole = pending.then(async (response) => {
    const { status, statusText } = response;
    // no-store: the browser must not answer a later request from its memory
    // cache, ahead of the queue. Our own cache already makes it fast.
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(status === 200 ? await response.arrayBuffer() : null, { status, statusText, headers });
  });
  whole.catch(() => {}); // reported to the page when its turn comes
  const turn = lastScript.then(() => whole);
  lastScript = turn.catch(() => {});
  return turn;
}

// Drops the caches of vendor versions we no longer serve, unless another tab
// may still be running an editor from one of them.
async function pruneVendorCaches() {
  const windows = await self.clients.matchAll({ type: 'window' });
  if (windows.length > 1) return;
  const current = VENDOR_CACHE_PREFIX + self.VENDOR.id;
  for (const name of await caches.keys()) {
    if (name.startsWith(VENDOR_CACHE_PREFIX) && name !== current) await caches.delete(name);
  }
}

// ------------------------------------------------- emulated server (http)

// Wire format: see src/server/wire.js.
async function forwardToDocServer(request, url, [, , endpoint, key, path = '']) {
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : null;
  const id = crypto.randomUUID();
  const channel = new BroadcastChannel(`onlineoffice:doc:${decodeURIComponent(key)}`);

  try {
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), REPLY_TIMEOUT_MS);
      channel.onmessage = ({ data }) => {
        if (data?.to !== 'http-client' || data.id !== id) return;
        clearTimeout(timer);
        resolve(data);
      };
      channel.postMessage({
        to: 'server',
        kind: 'http',
        id,
        method: request.method,
        endpoint,
        path,
        query: Object.fromEntries(url.searchParams),
        contentType: request.headers.get('Content-Type'),
        body,
      });
    });
    return new Response(reply.body, { status: reply.status, headers: reply.headers });
  } catch {
    return new Response('The document is not open in any tab', { status: 504 });
  } finally {
    channel.close();
  }
}
