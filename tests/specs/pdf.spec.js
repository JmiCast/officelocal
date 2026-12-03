// Export to PDF from the three editors. The editor sends what to draw and x2t
// writes the file, embedding the fonts we hand it (x2t/pdf-fonts.js).
import { test, expect } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Bench } from '../helpers/bench.js';
import { watchPrivacy } from '../helpers/privacy.js';

const fixture = (name) => readFile(new URL(`../fixtures/${name}`, import.meta.url));

const DOCUMENTS = [
  { file: 'acentos.doc' },
  // The spreadsheet editor asks for the print settings first.
  { file: 'acentos.xls', confirm: 'Guardar y descargar' },
  { file: 'acentos.ppt' },
];

for (const { file, confirm } of DOCUMENTS) {
  test(`export ${file} to pdf`, async ({ page, baseURL }) => {
    const privacy = watchPrivacy(page, baseURL);
    const bench = new Bench(page);
    await bench.goto();

    await bench.open(file, await fixture(file));
    const pdf = await bench.download('pdf', { confirm });

    // Kept for a look by eye: the assertions below cannot read the page.
    await mkdir('test-results/pdf', { recursive: true });
    await writeFile(`test-results/pdf/${file}.pdf`, pdf.data);

    const content = pdf.data.toString('latin1');
    expect(pdf.name).toBe(file.replace(/\.\w+$/, '.pdf'));
    expect(content.startsWith('%PDF-')).toBe(true);
    expect(content.trimEnd().endsWith('%%EOF')).toBe(true);
    // Text was drawn with a font x2t found and embedded.
    expect(content.includes('/FontFile')).toBe(true);
    privacy.assertClean();
  });
}
