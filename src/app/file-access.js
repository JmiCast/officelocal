// Reading and writing the user's files.
//
// Where the browser has the File System Access API (Chromium), a file keeps
// its handle so that saving overwrites it in place. Elsewhere files come from
// an <input type="file"> and are saved as downloads.

import { t } from './i18n.js';

/** @typedef {{ name: string, data: Uint8Array, handle: FileSystemFileHandle | null }} LocalFile */

const cancelled = (error) => error?.name === 'AbortError';

/** @returns {Promise<LocalFile>} */
async function read(file, handle = null) {
  return { name: file.name, data: new Uint8Array(await file.arrayBuffer()), handle };
}

function pickWithInput(extensions) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: extensions.join(',') });
    input.addEventListener('change', () => resolve(input.files[0] ? read(input.files[0]) : null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Asks the user for a file to open.
 * @param {string[]} extensions  e.g. ['.docx', '.odt']
 * @returns {Promise<LocalFile | null>} null if they cancel
 */
export async function pickFile(extensions) {
  if (!window.showOpenFilePicker) return pickWithInput(extensions);
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: t('Documentos'), accept: { 'application/octet-stream': extensions } }],
    });
    return read(await handle.getFile(), handle);
  } catch (error) {
    if (cancelled(error)) return null;
    throw error;
  }
}

/**
 * The file dropped on the page, if any.
 * @param {DragEvent} event
 * @returns {Promise<LocalFile | null>}
 */
export async function droppedFile(event) {
  const item = [...event.dataTransfer.items].find(({ kind }) => kind === 'file');
  if (!item) return null;
  // Both must be read before the handler returns: the items expire with it.
  const file = item.getAsFile();
  const handle = item.getAsFileSystemHandle?.().catch(() => null);
  return read(file, (await handle)?.kind === 'file' ? await handle : null);
}

/** @param {FileSystemFileHandle} handle  e.g. from the launch queue of an installed app */
export const openHandle = async (handle) => read(await handle.getFile(), handle);

/** Whether saves can overwrite a file the user chose instead of downloading a copy. */
export const canSaveInPlace = () => typeof window.showSaveFilePicker === 'function';

/**
 * Asks the user where to save. Needs a recent user gesture.
 * @param {{ suggestedName: string, description: string, mime: string, extension: string }} options
 * @returns {Promise<FileSystemFileHandle | null>} null if they cancel
 */
export async function pickSaveHandle({ suggestedName, description, mime, extension }) {
  try {
    return await window.showSaveFilePicker({
      suggestedName,
      types: [{ description, accept: { [mime]: [`.${extension}`] } }],
    });
  } catch (error) {
    if (cancelled(error)) return null;
    throw error;
  }
}

/** Asks for permission to write to a file the user opened. Needs a recent user gesture. */
export async function allowWriting(handle) {
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return (await handle.requestPermission(options)) === 'granted';
}

export async function write(handle, data) {
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

export function download(data, name, mime) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: mime }));
  link.download = name;
  link.click();
  // Give the browser time to start reading the blob.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
