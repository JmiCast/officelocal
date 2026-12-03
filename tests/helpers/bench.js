// Page object for the app (src/index.html), as the smoke tests drive it.
import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export class Bench {
  constructor(page) {
    this.page = page;
    this.editor = page.frameLocator('iframe[name="frameEditor"]');
  }

  /**
   * Native file pickers cannot be driven from a test, so by default the app is
   * made to believe the browser has none: it then opens files through an
   * <input> and saves them as downloads. `nativePickers: true` leaves them
   * alone, for tests that install their own. `path`: another page of the site.
   */
  async goto({ nativePickers = false, path = '/' } = {}) {
    if (!nativePickers) {
      await this.page.addInitScript(() => {
        window.showOpenFilePicker = undefined;
        window.showSaveFilePicker = undefined;
      });
    }
    await this.page.goto(path);
  }

  // Waits until the document is ready. Formats without a declared encoding
  // (csv, txt) make the editor ask first: accept its defaults.
  async ready() {
    const ready = this.page.locator('#status[data-state="ready"]');
    const accept = this.#optionsDialogAccept();
    // Two waits raced by hand: locators in different frames cannot be combined.
    // (`attached`, not visible: the status has no text when all is well.)
    const first = await Promise.race([
      ready.waitFor({ state: 'attached', timeout: 90_000 }).then(() => 'ready', () => null),
      accept.waitFor({ timeout: 90_000 }).then(() => 'dialog', () => null),
    ]);
    if (first === 'dialog') await accept.click();
    await expect(ready).toBeAttached({ timeout: 90_000 });
  }

  #optionsDialogAccept() {
    return this.editor.locator('.asc-window.modal:visible button', { hasText: 'Aceptar' });
  }

  /** @param {'word' | 'cell' | 'slide'} kind */
  async create(kind) {
    await this.page.locator(`[data-new="${kind}"]`).click();
    await this.ready();
  }

  /** Opens a file from the landing page, closing the current document first. */
  async open(name, buffer) {
    if (await this.page.locator('#workspace').isVisible()) await this.close();
    const chooser = this.page.waitForEvent('filechooser');
    await this.page.locator('#open').click();
    await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer });
    await this.ready();
  }

  async close() {
    await this.page.locator('#close').click();
    await expect(this.page.locator('#home')).toBeVisible();
  }

  /**
   * Clicks 'save', 'save-as' or 'pdf' and returns the downloaded file.
   * `confirm`: button of the editor's own dialog to press on the way, if it shows one.
   */
  async download(button = 'save', { confirm } = {}) {
    const pending = this.page.waitForEvent('download');
    await this.page.locator(`#${button}`).click();
    if (confirm) await this.editor.getByRole('button', { name: confirm, exact: true }).click();
    const download = await pending;
    await this.ready();
    return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
  }

  /** Converts with x2t in the page: builds fixtures in formats we have no sample of. */
  async convert(url, fromExt, toExt) {
    const base64 = await this.page.evaluate(
      async ([url, fromExt, toExt]) => {
        const { createConverter } = await import('/x2t/x2t-client.js');
        const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
        const converter = createConverter({ x2tUrl: '/vendor/x2t/', onlyofficeUrl: '/vendor/onlyoffice/' });
        const result = await converter.convert({ data, fromExt, toExt });
        let binary = '';
        for (const byte of result.data) binary += String.fromCharCode(byte);
        return btoa(binary);
      },
      [url, fromExt, toExt],
    );
    return Buffer.from(base64, 'base64');
  }
}
