// The shell around the editor: unsaved changes, saving to the user's files
// and the brand.
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';
import { packageText } from '../helpers/package-text.js';

const CANVAS = '#id_viewer_overlay';

async function type(bench, text) {
  await bench.editor.locator(CANVAS).click({ position: { x: 500, y: 150 } });
  await bench.page.keyboard.type(text, { delay: 20 });
}

test('the landing page carries the brand', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await expect(page.locator('.brand')).toContainText('OfficeLocal');
  await expect(page.locator('.hero h1')).toContainText('sin subir nada');
  await expect(page.locator('a[data-source-link]')).toHaveAttribute('href', /^https:\/\/github\.com\//);
  // A published page has a longer title, written for search engines (pages.spec.js).
  await expect(page).toHaveTitle(/OfficeLocal/);
  await page.screenshot({ path: 'test-results/shots/portada.png', fullPage: true });
});

test('the bar credits ONLYOFFICE and the editor shows no logo of its own', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');
  await expect(page.locator('#credit')).toBeVisible();
  await expect(page.locator('#credit')).toHaveAttribute('aria-label', 'Versión modificada basada en ONLYOFFICE de Ascensio System SIA');
  await page.locator('#credit').hover();
  await expect(page.locator('#credit')).toHaveAttribute('href', /\/onlyoffice\/LICENSE\.txt$/);
  await expect(bench.editor.locator('#toolbar')).toBeVisible();
  await expect(bench.editor.locator('#header-logo')).toBeHidden();
  await page.screenshot({ path: 'test-results/shots/editor.png' });
});

test('under /en/ the app and the editor are in English', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto({ path: '/en/' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#open')).toHaveText('Open a file');
  await expect(page.locator('.hero h1')).toContainText('nothing uploaded');
  await expect(page.locator('.brand')).toHaveAttribute('href', '/en/');
  // Only the other language is offered.
  await expect(page.locator('.languages a:visible')).toHaveText(['Español']);
  await page.screenshot({ path: 'test-results/shots/portada-en.png', fullPage: true });

  await bench.create('word');
  await expect(page.locator('#doc-name')).toHaveText('Document.docx');
  await expect(page.locator('#save')).toHaveText('Save');
  // The editor's own interface: its first tab.
  await expect(bench.editor.getByText('File', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/editor-en.png' });
  await bench.close();
});

test('unsaved changes are tracked and protected', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');
  await expect(page.locator('.doc-brand')).toContainText('OfficeLocal');

  const dirty = page.locator('#doc-dirty');
  await expect(dirty).toBeHidden();

  await type(bench, 'Texto sin guardar');
  await expect(dirty).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/editor.png' });

  // Closing asks first; saying no keeps the document open.
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.locator('#close').click();
  await expect(page.locator('#workspace')).toBeVisible();
  // The brand in the bar is a second way out and asks the same.
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.locator('#brand-home').click();
  await expect(page.locator('#workspace')).toBeVisible();

  await bench.download('save');
  await expect(dirty).toBeHidden();
  await bench.close();
});

test('Save inside the editor (Ctrl+S) saves the file', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();
  await bench.create('word');
  await type(bench, 'Guardado con el teclado');

  const pending = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const download = await pending;

  expect(download.suggestedFilename()).toBe('Documento.docx');
  await expect(page.locator('#doc-dirty')).toBeHidden();
});

test('with the File System Access API a document is saved in place', async ({ page }) => {
  // Stand-in for the native dialog: a real, writable file handle (in the
  // browser's private file system) and a count of how often we were asked.
  await page.addInitScript(() => {
    window.pickerCalls = 0;
    window.showSaveFilePicker = async ({ suggestedName }) => {
      window.pickerCalls += 1;
      const root = await navigator.storage.getDirectory();
      return root.getFileHandle(suggestedName, { create: true });
    };
  });
  const savedFile = () =>
    page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const file = await (await root.getFileHandle('Documento.docx')).getFile();
      return [...new Uint8Array(await file.arrayBuffer())];
    });

  const bench = new Bench(page);
  await bench.goto({ nativePickers: true });
  await bench.create('word');

  await type(bench, 'Primera versión');
  await page.locator('#save').click();
  await expect(page.locator('#status')).toHaveText('Guardado');
  expect(packageText(Buffer.from(await savedFile()))).toContain('Primera versión');

  // The second save goes to the same file without asking again.
  await type(bench, ' y segunda'); // clicking past the end of the line puts the caret there
  await expect(page.locator('#doc-dirty')).toBeVisible();
  await page.locator('#save').click();
  await expect(page.locator('#doc-dirty')).toBeHidden();
  expect(packageText(Buffer.from(await savedFile()))).toContain('Primera versión y segunda');
  expect(await page.evaluate(() => window.pickerCalls)).toBe(1);
});
