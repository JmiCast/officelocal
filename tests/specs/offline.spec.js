// Working offline: what was used once keeps working without a network.
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';
import { packageText } from '../helpers/package-text.js';

const TEXT = 'Escrito sin conexión';

test('after a first use, the app opens, edits, saves and exports without a network', async ({ page, context }) => {
  const bench = new Bench(page);
  await bench.goto();

  // First use, online: fills the caches with the text editor, x2t and the fonts of a pdf.
  await bench.create('word');
  await bench.editor.locator('#id_viewer_overlay').click({ position: { x: 500, y: 150 } });
  await page.keyboard.type('Con conexión', { delay: 20 });
  await bench.download('save');
  await bench.download('pdf');
  await bench.close();

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.brand')).toContainText('OfficeLocal');

  await bench.create('word');
  await bench.editor.locator('#id_viewer_overlay').click({ position: { x: 500, y: 150 } });
  await page.keyboard.type(TEXT, { delay: 20 });
  const saved = await bench.download('save');
  expect(packageText(saved.data)).toContain(TEXT);

  const pdf = await bench.download('pdf');
  expect(pdf.data.subarray(0, 5).toString('latin1')).toBe('%PDF-');
});

test('the two caches are kept apart', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');

  const caches = await page.evaluate(async () => {
    const summary = {};
    for (const name of await caches.keys()) {
      const paths = (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
      summary[name] = { files: paths.length, vendorFiles: paths.filter((path) => path.startsWith('/v/')).length };
    }
    return { summary, vendorId: self.VENDOR.id };
  });

  const vendor = caches.summary[`vendor-${caches.vendorId}`];
  expect(caches.summary.app.vendorFiles).toBe(0);
  expect(caches.summary.app.files).toBeGreaterThan(15);
  expect(vendor.files).toBeGreaterThan(50);
  expect(vendor.vendorFiles).toBe(vendor.files);
});
