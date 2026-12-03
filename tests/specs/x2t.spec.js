// The converter alone, without any editor: docx -> internal binary -> docx.
import { test, expect } from '@playwright/test';

test('x2t converts a docx to the editor format and back', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const { createConverter } = await import('/x2t/x2t-client.js');
    const converter = createConverter({ x2tUrl: '/vendor/x2t/', onlyofficeUrl: '/vendor/onlyoffice/' });

    const template = '/vendor/onlyoffice/document-templates/new/es-ES/new.docx';
    const docx = new Uint8Array(await (await fetch(template)).arrayBuffer());

    const bin = await converter.convert({ data: docx, fromExt: 'docx', toExt: 'bin' });
    const back = await converter.convert({ data: bin.data.slice(), fromExt: 'bin', toExt: 'docx', media: bin.media });

    const ascii = (bytes, n) => String.fromCharCode(...bytes.slice(0, n));
    return {
      binHead: ascii(bin.data, 20),
      binSize: bin.data.length,
      docxHead: ascii(back.data, 2),
      docxSize: back.data.length,
    };
  });

  expect(result.binHead).toMatch(/^DOCY;v\d+;\d+;/);
  expect(result.docxHead).toBe('PK');
  expect(result.docxSize).toBeGreaterThan(2000);
});
