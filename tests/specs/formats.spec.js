// Opening and saving the formats other than docx/xlsx/pptx.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { Bench } from '../helpers/bench.js';
import { packageText } from '../helpers/package-text.js';
import { watchPrivacy } from '../helpers/privacy.js';

const SAMPLES = '/vendor/onlyoffice/document-templates/sample/';
const fixture = (name) => readFile(new URL(`../fixtures/${name}`, import.meta.url));
const contains = (...words) => (buffer) => {
  const text = packageText(buffer);
  return words.every((word) => text.includes(word));
};

// Formats x2t writes: the fixture is made from an ONLYOFFICE sample with x2t,
// opened in the editor and saved in the same format.
const WRITABLE = [
  { from: 'sample.docx', ext: 'odt', valid: contains('key tools in modern society') },
  { from: 'sample.xlsx', ext: 'ods', valid: contains('DataWave Innovations') },
  { from: 'sample.pptx', ext: 'odp', valid: contains('Give it a try yourself') },
];

for (const { from, ext, valid } of WRITABLE) {
  test(`open a ${ext} and save it as ${ext}`, async ({ page, baseURL }) => {
    const privacy = watchPrivacy(page, baseURL);
    const bench = new Bench(page);
    await bench.goto();

    await bench.open(`Ejemplo.${ext}`, await bench.convert(SAMPLES + from, from.split('.').pop(), ext));
    const saved = await bench.download();

    expect(saved.name).toBe(`Ejemplo.${ext}`);
    expect(valid(saved.data), `saved ${ext} has the expected content`).toBe(true);
    privacy.assertClean();
  });
}

// Formats we only read (app/file-types.js): real files written by LibreOffice
// from tests/fixtures/acentos.{txt,csv,fodp}, with characters inside and
// outside Latin-1. They are saved in the modern equivalent.
const READ_ONLY = [
  { file: 'acentos.doc', savedAs: 'docx', valid: contains('José Ñandú € Łódź «cigüeña»', 'pingüino') },
  { file: 'acentos.txt', savedAs: 'docx', valid: contains('José Ñandú € Łódź «cigüeña»', 'pingüino') },
  { file: 'acentos.xls', savedAs: 'xlsx', valid: contains('José', 'Málaga', '€', 'Łódź') },
  { file: 'acentos.csv', savedAs: 'xlsx', valid: contains('José', 'Málaga', '€', 'Łódź') },
  { file: 'acentos.ppt', savedAs: 'pptx', valid: contains('José Ñandú € Łódź «cigüeña»') },
];

for (const { file, savedAs, valid } of READ_ONLY) {
  test(`open ${file} and save it as ${savedAs}`, async ({ page, baseURL }) => {
    const privacy = watchPrivacy(page, baseURL);
    const bench = new Bench(page);
    await bench.goto();

    // csv and txt make the editor ask for the encoding; the bench accepts its guess.
    await bench.open(file, await fixture(file));
    const saved = await bench.download();

    expect(saved.name).toBe(file.replace(/\.\w+$/, `.${savedAs}`));
    expect(valid(saved.data), `saved ${savedAs} keeps every character`).toBe(true);
    privacy.assertClean();
  });
}

// Word writes accented letters in rtf as 8-bit escapes (\\'e9), which need the
// code page tables of ICU to be read.
test('open an rtf written by Word and save it as rtf', async ({ page, baseURL }) => {
  const privacy = watchPrivacy(page, baseURL);
  const bench = new Bench(page);
  await bench.goto();

  await bench.open('acentos-word.rtf', await fixture('acentos-word.rtf'));
  const saved = await bench.download();
  expect(saved.name).toBe('acentos-word.rtf');

  // Back through x2t: the text of the saved rtf, as a docx.
  const docx = await bench.convert(`data:application/rtf;base64,${saved.data.toString('base64')}`, 'rtf', 'docx');
  expect(contains('José Ñandú € «cigüeña»')(docx)).toBe(true);
  privacy.assertClean();
});

// "Download as" in the editor's File tab: formats our Save button does not
// write. Codes are AVS_OFFICESTUDIO_FILE_* (server/formats.js).
const DOWNLOAD_AS = [
  { file: 'acentos.doc', name: 'acentos.txt', format: 0x45, valid: (data) => data.toString('utf8').includes('José Ñandú € Łódź «cigüeña»') },
  { file: 'acentos.xls', name: 'acentos.csv', format: 0x104, valid: (data) => data.toString('utf8').includes('José,Málaga,"12,50 €"') },
];

for (const { file, name, format, valid } of DOWNLOAD_AS) {
  test(`download ${file} as ${name} from the editor`, async ({ page, baseURL }) => {
    const privacy = watchPrivacy(page, baseURL);
    const bench = new Bench(page);
    await bench.goto();
    await bench.open(file, await fixture(file));

    const pending = page.waitForEvent('download');
    await bench.editor.locator('[data-layout-name="toolbar-file"], a[data-tab="file"]').first().click();
    await bench.editor.getByText('Descargar como').first().click();
    await bench.editor.locator(`.btn-doc-format[format="${format}"]`).click();
    // Two dialogs: a warning about what the format loses, then its options.
    const dialog = bench.editor.locator('.asc-window.modal:visible');
    await dialog.locator('button.primary').click();
    await dialog.getByText('Codificación').waitFor();
    await dialog.locator('button.primary').click();

    const download = await pending;
    expect(download.suggestedFilename()).toBe(name);
    expect(valid(await readFile(await download.path())), `${name} keeps every character`).toBe(true);
    privacy.assertClean();
  });
}

// x2t alone would drop every accent of a file that is not UTF-8.
test('a Windows-1252 csv is decoded before it reaches x2t', async ({ page }) => {
  const bench = new Bench(page);
  await bench.goto();

  const xlsx = await page.evaluate(async (bytes) => {
    const { toUtf8 } = await import('/server/text-encoding.js');
    const { createConverter } = await import('/x2t/x2t-client.js');
    const WINDOWS_1252 = 44;
    const SEMICOLON = 2;
    const converter = createConverter({ x2tUrl: '/vendor/x2t/', onlyofficeUrl: '/vendor/onlyoffice/' });
    const { data } = await converter.convert({
      data: toUtf8(new Uint8Array(bytes), WINDOWS_1252),
      fromExt: 'csv',
      toExt: 'xlsx',
      params: { formatTo: 0x101, codepage: 46, delimiter: SEMICOLON },
    });
    return [...data];
  }, [...(await fixture('acentos-1252.csv'))]);

  expect(contains('José', 'Málaga', '€')(Buffer.from(xlsx))).toBe(true);
});
