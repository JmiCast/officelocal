// What the page tells the maintainer (app/telemetry.js), with the API stubbed:
// the counters, the problem report and the rating card, and never the
// document's content or name.
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';

const CANVAS = '#id_viewer_overlay';

/** Answers /api/v1/* with 204 and keeps what was sent. */
async function stubApi(page) {
  const sent = [];
  await page.route('**/api/v1/*', async (route) => {
    const kind = new URL(route.request().url()).pathname.split('/').pop();
    sent.push({ kind, body: route.request().postDataJSON(), raw: route.request().postData() ?? '' });
    await route.fulfill({ status: 204 });
  });
  return sent;
}

test('usage is counted without the document', async ({ page }) => {
  const sent = await stubApi(page);
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');
  await bench.editor.locator(CANVAS).click({ position: { x: 500, y: 150 } });
  await page.keyboard.type('Texto confidencial 4821', { delay: 20 });
  await bench.download('save');
  await bench.close();

  const usage = sent.filter((s) => s.kind === 'usage').map((s) => s.body);
  expect(usage).toEqual(
    expect.arrayContaining([{ event: 'visit', detail: '' }, { event: 'new', detail: 'word' }, { event: 'save', detail: 'docx' }]),
  );
  for (const { raw } of sent) {
    expect(raw).not.toContain('confidencial');
    expect(raw).not.toContain('Documento');
  }
});

test('a problem is reported from the editor, showing what is sent', async ({ page }) => {
  const sent = await stubApi(page);
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('cell');

  await page.locator('#report').click();
  const dialog = page.locator('#report-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#report-context-preview')).toContainText('"format": "xlsx"');

  // Nothing to send yet: it says so and stays open.
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await expect(dialog.locator('#report-status')).toHaveAttribute('data-kind', 'error');

  await dialog.locator('#report-message').fill('La fórmula SUMA no se recalcula');
  await page.screenshot({ path: 'test-results/shots/reportar.png' });
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await expect(dialog).toBeHidden();

  const report = sent.find((s) => s.kind === 'report');
  expect(report.body.message).toBe('La fórmula SUMA no se recalcula');
  expect(report.body.context).toMatchObject({ editor: 'cell', format: 'xlsx' });
  expect(report.raw).not.toContain('Hoja de cálculo');
  await bench.close();
});

test('the rating card comes after the second document, once a day', async ({ page }) => {
  const sent = await stubApi(page);
  const bench = new Bench(page);
  await bench.goto();
  const card = page.locator('#rating');

  await bench.create('word');
  await bench.close();
  await expect(card).toBeHidden();

  await bench.create('word');
  await bench.close();
  await expect(card).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/valoracion.png' });
  await card.getByRole('button', { name: 'Mal' }).click();
  await expect(card.locator('#rating-question')).toHaveText('¿Qué ha fallado?');
  await card.locator('#rating-comment').fill('Tarda en abrir');
  await card.getByRole('button', { name: 'Enviar' }).click();
  await expect(card.locator('#rating-thanks')).toBeVisible();
  expect(sent.find((s) => s.kind === 'rating').body).toEqual({ score: 1, comment: 'Tarda en abrir' });

  await bench.create('word');
  await bench.close();
  await expect(card).toBeHidden();
});
