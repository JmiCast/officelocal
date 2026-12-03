// The light/dark button: the shell switches at once and the open document is
// reopened in the editor with the same theme, keeping its unsaved changes.
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';
import { packageText } from '../helpers/package-text.js';

const CANVAS = '#id_viewer_overlay';

test('the theme button switches the shell and the editor, keeping the text', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');
  await bench.editor.locator(CANVAS).click({ position: { x: 500, y: 150 } });
  await page.keyboard.type('Texto antes del cambio', { delay: 20 });
  await expect(page.locator('#doc-dirty')).toBeVisible();

  const html = page.locator('html');
  const ready = page.locator('#status[data-state="ready"]');
  for (let i = 0; i < 2; i++) {
    const next = (await html.evaluate((el) => el.classList.contains('theme-dark'))) ? 'light' : 'dark';
    await page.locator('#theme').click();
    await expect(html).toHaveAttribute('data-theme', next);
    await expect(ready).toBeAttached({ timeout: 30_000 });
    await expect(bench.editor.locator('body')).toHaveClass(new RegExp(`theme-type-${next}`));
    // Same document, still unsaved.
    await expect(page.locator('#doc-name')).toHaveText('Documento.docx');
    await expect(page.locator('#doc-dirty')).toBeVisible();
    if (next === 'dark') await page.screenshot({ path: 'test-results/shots/editor-oscuro.png' });
  }

  // The text survived: saving produces a file that contains it.
  const saved = await bench.download('save');
  expect(packageText(saved.data)).toContain('Texto antes del cambio');
  await bench.close();
});
