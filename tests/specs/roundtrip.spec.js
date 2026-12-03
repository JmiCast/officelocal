// The core promise, for each editor: with the stock ONLYOFFICE client and no
// server, create a document, type in it, save it, reopen what was saved and
// find the text there.
import { test, expect } from '@playwright/test';
import { Bench } from '../helpers/bench.js';
import { packageText } from '../helpers/package-text.js';
import { watchPrivacy } from '../helpers/privacy.js';

const TEXT = 'Hola desde OnlineOffice';

const EDITORS = [
  { ext: 'docx', kind: 'word', canvas: '#id_viewer_overlay', at: { x: 500, y: 150 } },
  { ext: 'xlsx', kind: 'cell', canvas: '#ws-canvas-graphic-overlay', at: { x: 150, y: 60 }, commit: 'Enter' },
  // The click lands on the title placeholder of the first slide.
  { ext: 'pptx', kind: 'slide', canvas: '#id_viewer_overlay', at: { x: 460, y: 237 } },
];

for (const { ext, kind, canvas, at, commit } of EDITORS) {
  test(`create, type, save and reopen a ${ext} without a server`, async ({ page, baseURL }) => {
    const privacy = watchPrivacy(page, baseURL);
    const bench = new Bench(page);
    await bench.goto();

    await bench.create(kind);
    await bench.editor.locator(canvas).click({ position: at });
    await page.keyboard.type(TEXT, { delay: 20 });
    if (commit) await page.keyboard.press(commit);

    const saved = await bench.download();
    expect(saved.name).toMatch(new RegExp(`\\.${ext}$`));
    expect(packageText(saved.data)).toContain(TEXT);

    // Reopen the saved file in a fresh editor and save again: the text survives.
    await bench.open(`Guardado.${ext}`, saved.data);
    const resaved = await bench.download();
    expect(packageText(resaved.data)).toContain(TEXT);

    privacy.assertClean();
  });
}
