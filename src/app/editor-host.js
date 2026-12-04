// Opens a local file in the stock ONLYOFFICE editor, backed by the in-page
// Document Server. Uses only the public DocsAPI.DocEditor API.

import { ONLYOFFICE_URL, ONLYOFFICE_BUILD_NUMBER } from '../config.js';
import { DocSession } from '../server/doc-session.js';
import { editorFor, extensionOf, saveTypeFor } from './file-types.js';
import { locale, t } from './i18n.js';
import { editorTheme } from './theme.js';

let apiPromise = null;

function loadDocsApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${ONLYOFFICE_URL}web-apps/apps/api/documents/api.js`;
    script.onload = () => resolve(window.DocsAPI);
    script.onerror = () => reject(new Error(t('No se pudo cargar el editor.')));
    document.head.append(script);
  });
  return apiPromise;
}

// Our stylesheet for the editor's page (same origin). The element is created
// in the frame's own document, once the editor's page has replaced the blank one.
function addOurStyles(frame) {
  frame.addEventListener('load', () => {
    const link = frame.contentDocument.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('editor-frame/editor.css', document.baseURI).href;
    frame.contentDocument.head.append(link);
  }, { once: true });
}

// How long a save waits for the editor to report its pending changes.
const SETTLE_TIMEOUT_MS = 4000;

// Everything that would phone home or needs a real server is switched off.
const CUSTOMIZATION = {
  plugins: false,
  macros: false,
  help: false,
  feedback: false,
  suggestFeature: false, // a link to a form on onlyoffice.com
  goback: false,
  // Save / Ctrl+S in the editor reach our server as a "force save", which we
  // turn into a save to the user's disk (onSaveRequest).
  forcesave: true,
  anonymous: { request: false },
  // Our own bar already shows the file name and Save: fold the editor's title
  // row into its tab row and drop the repeated name. The logo stays.
  compactHeader: true,
  toolbarHideFileName: true,
  // "What's new" pop-ups: untranslated, and noise for a first-time user.
  features: { featuresTips: false },
};

/**
 * @param {object} options
 * @param {string} options.placeholderId  id of the element the editor replaces
 * @param {{ name: string, data: Uint8Array }} options.file
 * @param {{ convert: Function }} options.converter
 * @param {() => void} [options.onEdit]  the document changed
 * @param {() => Promise<void>} [options.onSaveRequest]  the user pressed Save inside the editor
 * @param {(error: Error) => void} [options.onError]  the editor failed after the document opened
 * @returns {Promise<{ save: (fileType?: string, options?: {flushed?: boolean}) => Promise<{data: Uint8Array, fileType: string, complete: boolean}>, destroy: () => void }>}
 */
export async function openEditor({ placeholderId, file, converter, onEdit, onSaveRequest, onError }) {
  const DocsAPI = await loadDocsApi();
  const fileType = extensionOf(file.name);
  const documentType = editorFor(fileType);
  if (!documentType) throw new Error(t('Formato no admitido: .{format}', { format: fileType }));

  // Unique per opening: the editor caches by key.
  const key = crypto.randomUUID().replaceAll('-', '');
  const session = new DocSession({
    key,
    source: { fileType, data: file.data },
    converter,
    build: { version: DocsAPI.DocEditor.version(), number: ONLYOFFICE_BUILD_NUMBER },
    onSaveRequest,
  });

  let pendingSave = null;
  let editor = null;
  let ready = false; // loading a document also reports changes; those are not the user's
  // The editor reports "modified" on an edit and "not modified" once it has
  // handed the changes to our server, which it does by itself moments later.
  let modified = false;
  let onSettled = null;

  // Resolves when the editor holds no change it has not reported yet (true),
  // or after a while if the user keeps typing (false).
  const settled = () =>
    new Promise((resolve) => {
      if (!modified) return resolve(true);
      const timer = setTimeout(() => resolve(false), SETTLE_TIMEOUT_MS);
      onSettled = () => {
        clearTimeout(timer);
        resolve(true);
      };
    });

  await new Promise((resolve, reject) => {
    editor = new DocsAPI.DocEditor(placeholderId, {
      width: '100%',
      height: '100%',
      documentType,
      document: {
        fileType,
        key,
        title: file.name,
        // Never fetched: our server already holds the bytes. Required by api.js.
        url: new URL(`${ONLYOFFICE_URL}cache/files/${key}/source.${fileType}`, location.href).href,
        permissions: { edit: true, download: true, print: true, chat: false, protect: false },
      },
      editorConfig: {
        mode: 'edit',
        lang: locale,
        user: { id: 'local', name: t('Yo') },
        coEditing: { mode: 'fast', change: false },
        // The editor reads the theme from storage first (app/theme.js); this
        // public setting is the same choice, should that ever change.
        customization: { ...CUSTOMIZATION, uiTheme: editorTheme() },
      },
      events: {
        onDocumentReady: resolve,
        onError: ({ data }) => {
          const error = new Error(t('Error del editor {code}: {description}', { code: data.errorCode, description: data.errorDescription }));
          reject(error);
          pendingSave?.reject(error);
          pendingSave = null;
          if (ready) onError?.(error);
        },
        onDocumentStateChange: ({ data }) => {
          modified = data;
          if (!ready) return;
          if (modified) return onEdit?.();
          onSettled?.();
          onSettled = null;
        },
        // The emulated server converted the document; fetch the result (from
        // memory, through the service worker).
        onDownloadAs: async ({ data }) => {
          const save = pendingSave;
          pendingSave = null;
          try {
            const response = await fetch(data.url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            save?.resolve({ data: new Uint8Array(await response.arrayBuffer()), fileType: data.fileType });
          } catch (error) {
            save?.reject(error);
          }
        },
      },
    });
    addOurStyles(document.querySelector('iframe[name="frameEditor"]'));
  });

  ready = true;

  return {
    /**
     * Serialises the document as it is now, by default in its own format (see
     * file-types.js). Only the last request is answered: the editor may show a
     * dialog of its own first (print settings) and tells nobody if the user
     * cancels it, so an earlier request can stay unanswered for ever. Starting
     * another one rejects it with `superseded: true`.
     *
     * `complete` tells whether the result is known to hold every edit. An edit
     * is only announced when the editor goes from "not modified" to
     * "modified", so we wait for it to be "not modified" before serialising;
     * if the user kept typing through the wait, later edits could go unnoticed
     * and the caller should keep treating the document as changed.
     * `flushed`: the request comes from the editor's own Save, which reports
     * its changes first (and stays "modified" until we answer): no wait.
     */
    async save(targetType = saveTypeFor(fileType), { flushed = false } = {}) {
      pendingSave?.reject(Object.assign(new Error(t('Guardado sustituido por otro.')), { superseded: true }));
      const complete = flushed || (await settled());
      const result = await new Promise((resolve, reject) => {
        pendingSave = { resolve, reject };
        editor.downloadAs(targetType);
      });
      return { ...result, complete };
    },

    destroy() {
      editor.destroyEditor();
      session.close();
    },
  };
}
