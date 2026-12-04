// Entry point of the shell: the landing page and the bar around the editor.

import { ONLYOFFICE_URL, SOURCE_URL, X2T_URL } from '../config.js';
import { createConverter } from '../x2t/x2t-client.js';
import { applyBrand } from './brand.js';
import { droppedFile, openHandle, pickFile } from './file-access.js';
import { NEW_DOCUMENTS, NEW_DOCUMENTS_LOCALE, OPENABLE_EXTENSIONS, editorFor, extensionOf, saveTypeFor } from './file-types.js';
import { t, translatePage } from './i18n.js';
import { setUpRating } from './rating.js';
import { setUpReport } from './report.js';
import { ensureServiceWorker } from './service-worker.js';
import { count, reportError } from './telemetry.js';
import { currentTheme, setTheme, watchTheme } from './theme.js';
import { Workspace } from './workspace.js';

const $ = (id) => document.getElementById(id);

// Before anything reads a text of the page.
translatePage();

const baseTitle = document.title;
let productName = null;

const workspace = new Workspace({
  container: $('editor-area'),
  converter: createConverter({ x2tUrl: X2T_URL, onlyofficeUrl: ONLYOFFICE_URL }),
  onChange: render,
  onSaveRequest: () => save({ fromEditor: true }),
  onEditorError: (error) => failed('editor', error),
});

const rating = setUpRating($('rating'));
const report = setUpReport($('report-dialog'), () => {
  const format = workspace.name ? extensionOf(workspace.name) : '';
  return { editor: editorFor(format) ?? '', format };
});

/** Tells the maintainer (app/telemetry.js); never the document's name. */
function failed(action, error, format = workspace.name ? extensionOf(workspace.name) : '') {
  reportError(action, error, { format, name: workspace.name });
}

// ------------------------------------------------------------------ view

function setStatus(state, text = '') {
  $('status').dataset.state = state;
  $('status').textContent = text;
  for (const id of ['save', 'save-as', 'pdf', 'theme']) $(id).disabled = state !== 'ready';
}

// The editor measures its container when created: the workspace must be on
// screen before a document starts loading.
function showWorkspace(visible) {
  $('home').hidden = visible;
  $('workspace').hidden = !visible;
}

function render() {
  if (workspace.name) $('doc-name').textContent = workspace.name;
  $('doc-dirty').hidden = !workspace.dirty;
  const site = productName ?? baseTitle;
  // A page published with its brand keeps the title it was written with.
  const idle = document.documentElement.dataset.brand ? baseTitle : site;
  document.title = workspace.isOpen ? `${workspace.dirty ? '● ' : ''}${workspace.name} — ${site}` : idle;
}

function renderTheme() {
  const dark = currentTheme() === 'dark';
  document.documentElement.classList.toggle('theme-dark', dark);
  const label = dark ? t('Cambiar a modo claro') : t('Cambiar a modo oscuro');
  $('theme').title = label;
  $('theme').setAttribute('aria-label', label);
}

function showNotice(text) {
  $('notice').textContent = text;
  $('notice').hidden = !text;
}

const confirmDiscard = () =>
  !workspace.dirty ||
  confirm(`${t('«{name}» tiene cambios sin guardar.', { name: workspace.name })}\n\n${t('¿Quieres descartarlos?')}`);

// --------------------------------------------------------------- actions

/** @param {{ kind?: string }} [origin]  set for a new, empty document */
async function open(file, { kind } = {}) {
  if (!file || !confirmDiscard()) return;
  showNotice('');
  if (!editorFor(extensionOf(file.name))) {
    const formats = OPENABLE_EXTENSIONS.join(', ');
    return showNotice(t('No sabemos abrir «{name}». Formatos admitidos: {formats}.', { name: file.name, formats }));
  }
  showWorkspace(true);
  $('doc-name').textContent = file.name;
  setStatus('loading', t('Abriendo…'));
  try {
    await ensureServiceWorker();
    await workspace.open(file);
    setStatus('ready');
    if (kind) count('new', kind);
    else count('open', extensionOf(file.name));
    // Ask the browser not to evict what makes the app work offline.
    navigator.storage?.persist?.();
  } catch (error) {
    console.error(error);
    reportError('open', error, { format: extensionOf(file.name), name: file.name });
    workspace.close();
    showWorkspace(false);
    setStatus('error');
    showNotice(t('No se pudo abrir «{name}». {reason}', { name: file.name, reason: error.message }));
  }
}

async function openNew(kind) {
  const { template, name } = NEW_DOCUMENTS[kind];
  const response = await fetch(`${ONLYOFFICE_URL}document-templates/new/${NEW_DOCUMENTS_LOCALE}/${template}`);
  await open({ name, data: new Uint8Array(await response.arrayBuffer()), handle: null }, { kind });
}

async function save(options) {
  setStatus('saving', t('Guardando…'));
  const format = saveTypeFor(extensionOf(workspace.name));
  try {
    const saved = await workspace.save(options);
    setStatus('ready', saved ? t('Guardado') : '');
    if (saved) count('save', format);
  } catch (error) {
    console.error(error);
    failed('save', error);
    setStatus('error', t('No se pudo guardar: {reason}', { reason: error.message }));
    // Let them try again: the document is still open and intact.
    for (const id of ['save', 'save-as', 'pdf']) $(id).disabled = false;
    throw error;
  }
}

async function exportPdf() {
  try {
    await workspace.exportPdf();
    count('pdf', editorFor(extensionOf(workspace.name)));
  } catch (error) {
    if (error.superseded) return;
    console.error(error);
    failed('pdf', error);
    setStatus('error', t('No se pudo crear el PDF: {reason}', { reason: error.message }));
    for (const id of ['save', 'save-as', 'pdf']) $(id).disabled = false;
  }
}

// The open editor cannot change theme by itself: it is reopened with the
// document as it is now (see app/theme.js).
async function switchTheme() {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  renderTheme();
  if (!workspace.isOpen) return;
  setStatus('loading', t('Cambiando el tema…'));
  try {
    await workspace.reload();
    setStatus('ready');
  } catch (error) {
    console.error(error);
    failed('theme', error);
    setStatus('error', t('No se pudo cambiar el tema: {reason}', { reason: error.message }));
  }
}

function close() {
  if (!confirmDiscard()) return;
  workspace.close();
  showWorkspace(false);
  setStatus('idle');
  rating.afterClose();
}

// ---------------------------------------------------------------- wiring

for (const button of document.querySelectorAll('[data-new]')) {
  button.addEventListener('click', () => openNew(button.dataset.new));
}
$('open').addEventListener('click', async () => open(await pickFile(OPENABLE_EXTENSIONS)));
$('save').addEventListener('click', () => save().catch(() => {}));
$('save-as').addEventListener('click', () => save({ as: true }).catch(() => {}));
$('pdf').addEventListener('click', exportPdf);
$('theme').addEventListener('click', switchTheme);
$('report').addEventListener('click', () => report.open());
watchTheme(renderTheme);
renderTheme();
$('close').addEventListener('click', close);
$('brand-home').addEventListener('click', close);

// A file can be dropped anywhere on the landing page.
const home = $('home');
home.addEventListener('dragover', (event) => {
  event.preventDefault();
  home.classList.add('dragging');
});
home.addEventListener('dragleave', (event) => {
  if (!home.contains(event.relatedTarget)) home.classList.remove('dragging');
});
home.addEventListener('drop', async (event) => {
  event.preventDefault();
  home.classList.remove('dragging');
  open(await droppedFile(event));
});

// Ctrl/Cmd+S while the focus is on our bar; inside the editor its own Save
// reaches the workspace through the emulated server.
window.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's' || !workspace.isOpen) return;
  event.preventDefault();
  if (!$('save').disabled) save().catch(() => {});
});

window.addEventListener('beforeunload', (event) => {
  if (!workspace.dirty) return;
  event.preventDefault();
  event.returnValue = ''; // older browsers only ask when this is set
});

// Installed as an app, the system can hand us the file to open.
window.launchQueue?.setConsumer(async ({ files }) => {
  if (files.length) open(await openHandle(files[0]));
});

// The license the editor comes under, for whoever follows the credit in the bar.
document.getElementById('credit').href = `${ONLYOFFICE_URL}LICENSE.txt`;

applyBrand().then((name) => {
  productName = name;
  render();
  // The link to the source the AGPL asks for: any `<a data-source-link>` in the
  // page or in the brand's texts. Without a URL it stays as plain text.
  if (!SOURCE_URL) return;
  for (const link of document.querySelectorAll('a[data-source-link]')) link.href = SOURCE_URL;
});

// Get the service worker ready before the first document is opened.
ensureServiceWorker().catch((error) => showNotice(error.message));

// A page can ask for a new document at once (<html data-start="word">): the
// address people keep in their bookmarks to go straight to an editor. The
// landing page stays hidden until then (app.css).
const root = document.documentElement;
const started = NEW_DOCUMENTS[root.dataset.start] ? openNew(root.dataset.start) : Promise.resolve();
started.finally(() => delete root.dataset.start);

// Anything that escapes the handlers above.
window.addEventListener('error', (event) => failed('script', event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => failed('script', event.reason));

count('visit');
