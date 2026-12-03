// Checks that scripts/update left a usable, correctly laid out vendor/ tree.
import { test, expect } from '@playwright/test';

const OO = '/vendor/onlyoffice';

test('the official api.js loads and exposes DocsAPI', async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ url: `${OO}/web-apps/apps/api/documents/api.js` });
  expect(await page.evaluate(() => typeof window.DocsAPI?.DocEditor)).toBe('function');
});

test('web-apps, sdkjs, fonts and x2t are served with the right types', async ({ request }) => {
  const expected = {
    [`${OO}/web-apps/apps/documenteditor/main/index.html`]: 'text/html',
    [`${OO}/web-apps/apps/documenteditor/main/locale/es.json`]: 'application/json',
    [`${OO}/sdkjs/word/sdk-all-min.js`]: 'javascript',
    [`${OO}/sdkjs/common/AllFonts.js`]: 'javascript',
    '/vendor/x2t/x2t.wasm': 'application/wasm',
  };
  for (const [url, type] of Object.entries(expected)) {
    const res = await request.head(url);
    expect(res.status(), url).toBe(200);
    expect(res.headers()['content-type'], url).toContain(type);
  }
});

test('the download cache is not exposed', async ({ request }) => {
  const res = await request.get('/vendor/.cache/');
  expect(res.status()).toBe(403);
});
