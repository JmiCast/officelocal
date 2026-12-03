// What the hosting must do for dist/ (deploy/htaccess*). Only runs against a
// build: docker compose -f compose.dist.yaml --profile test run --rm test
import { test, expect } from '@playwright/test';

test.skip(process.env.TARGET !== 'dist', 'needs dist/ served with its .htaccess');

const vendorUrl = async (request) => {
  const info = await (await request.get('/vendor-info.js')).text();
  return /url: "([^"]+)"/.exec(info)[1];
};

test('our code is revalidated and vendor is cached for ever', async ({ request }) => {
  const vendor = await vendorUrl(request);
  for (const path of ['/', '/sw.js', '/vendor-info.js', '/app/main.js']) {
    expect((await request.get(path)).headers()['cache-control'], path).toBe('no-cache');
  }
  for (const path of ['onlyoffice/sdkjs/word/sdk-all-min.js', 'onlyoffice/fonts/000', 'x2t/x2t.js']) {
    const response = await request.get(vendor + path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['cache-control'], path).toContain('immutable');
  }
});

test('x2t.wasm is served precompressed with brotli', async ({ request }) => {
  const vendor = await vendorUrl(request);
  const compressed = await request.fetch(`${vendor}x2t/x2t.wasm`, { method: 'HEAD', headers: { 'Accept-Encoding': 'br' } });
  expect(compressed.headers()['content-encoding']).toBe('br');
  expect(compressed.headers()['content-type']).toBe('application/wasm');
  expect(Number(compressed.headers()['content-length'])).toBeLessThan(12_000_000);

  const plain = await request.fetch(`${vendor}x2t/x2t.wasm`, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
  expect(plain.headers()['content-encoding']).toBeUndefined();
  expect(plain.headers()['content-type']).toBe('application/wasm');
});

test('the browser is told to keep everything on this origin', async ({ request }) => {
  const policy = (await request.get('/')).headers()['content-security-policy'];
  expect(policy).toContain("default-src 'self' blob: data:");
  expect(policy).not.toMatch(/https?:/);
});

test('the editor does not get a service worker of its own', async ({ request }) => {
  const vendor = await vendorUrl(request);
  expect((await request.get(`${vendor}onlyoffice/document_editor_service_worker.js`)).status()).toBe(404);
});

test('nothing we left out of dist/ is offered', async ({ request }) => {
  const vendor = await vendorUrl(request);
  expect((await request.get(`${vendor}onlyoffice/web-apps/apps/pdfeditor/main/index.html`)).status()).toBe(404);
  expect((await request.get(`${vendor}.cache/`)).status()).toBe(404);
});
