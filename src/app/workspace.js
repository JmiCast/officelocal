// The document being edited: where it came from, where it is saved and
// whether it has changes that are not in the user's file yet.

import { openEditor } from './editor-host.js';
import { allowWriting, canSaveInPlace, download, pickSaveHandle, write } from './file-access.js';
import { extensionOf, replaceExtension, saveTypeFor, writtenFormat } from './file-types.js';

export class Workspace {
  #container;
  #converter;
  #onChange;
  #onSaveRequest;
  #onEditorError;

  #editor = null;
  #handle = null; // the user's file, when the browser lets us write to it
  #name = null;
  #dirty = false;

  /**
   * @param {object} options
   * @param {HTMLElement} options.container  where the editor is shown
   * @param {{ convert: Function }} options.converter
   * @param {() => void} options.onChange  name or unsaved state changed
   * @param {() => Promise<void>} options.onSaveRequest  the user pressed Save inside the editor
   * @param {(error: Error) => void} [options.onEditorError]  the editor failed after opening
   */
  constructor({ container, converter, onChange, onSaveRequest, onEditorError }) {
    this.#container = container;
    this.#converter = converter;
    this.#onChange = onChange;
    this.#onSaveRequest = onSaveRequest;
    this.#onEditorError = onEditorError;
  }

  get isOpen() {
    return this.#editor !== null;
  }

  get name() {
    return this.#name;
  }

  /** Whether the document has changes the user has not saved to a file. */
  get dirty() {
    return this.#dirty;
  }

  /** @param {import('./file-access.js').LocalFile} file */
  async open(file) {
    this.close();
    // DocsAPI replaces the placeholder element with its iframe.
    this.#container.innerHTML = '<div id="editor"></div>';
    this.#editor = await openEditor({
      placeholderId: 'editor',
      file,
      converter: this.#converter,
      onEdit: () => this.#update({ dirty: true }),
      onSaveRequest: this.#onSaveRequest,
      onError: this.#onEditorError,
    });
    this.#handle = file.handle ?? null;
    this.#update({ name: file.name, dirty: false });
  }

  /**
   * Opens the document again, as it is now, in a new editor (to apply a theme).
   * The user's file is not touched and unsaved changes stay unsaved; the
   * editor's undo history is lost.
   */
  async reload() {
    const fileType = saveTypeFor(extensionOf(this.#name));
    const { data, complete } = await this.#editor.save(fileType);
    const { handle, name, dirty } = { handle: this.#handle, name: this.#name, dirty: this.#dirty || !complete };
    await this.open({ name: replaceExtension(name, fileType), data, handle });
    this.#update({ name, dirty });
  }

  /**
   * Writes the document to the user's file, asking where if it has none yet
   * (or with `as`). Without the File System Access API it is downloaded.
   * `fromEditor`: the user pressed Save inside the editor (see editor-host.js).
   * @returns {Promise<boolean>} false if the user cancelled
   */
  async save({ as = false, fromEditor = false } = {}) {
    const fileType = saveTypeFor(extensionOf(this.#name));
    const format = writtenFormat(fileType);
    const name = replaceExtension(this.#name, fileType);

    // Dialogs first, while the user's click still counts as a gesture.
    let handle = null;
    if (canSaveInPlace()) {
      const reusable = !as && this.#handle && extensionOf(this.#handle.name) === fileType;
      handle = reusable ? this.#handle : await pickSaveHandle({ suggestedName: name, ...format });
      if (!handle || !(await allowWriting(handle))) return false;
    }

    const { data, complete } = await this.#editor.save(fileType, { flushed: fromEditor });
    if (handle) await write(handle, data);
    else download(data, name, format.mime);

    this.#handle = handle;
    this.#update({ name: handle?.name ?? name, dirty: !complete });
    return true;
  }

  /** Downloads the document as PDF. The file being edited stays as it is. */
  async exportPdf() {
    const { data } = await this.#editor.save('pdf');
    download(data, replaceExtension(this.#name, 'pdf'), writtenFormat('pdf').mime);
  }

  close() {
    this.#editor?.destroy();
    this.#editor = null;
    this.#handle = null;
    this.#container.replaceChildren();
    this.#update({ name: null, dirty: false });
  }

  #update({ name = this.#name, dirty = this.#dirty }) {
    if (name === this.#name && dirty === this.#dirty) return;
    this.#name = name;
    this.#dirty = dirty;
    this.#onChange();
  }
}
