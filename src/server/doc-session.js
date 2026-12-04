// One open document, as the ONLYOFFICE Document Server would see it.
//
// Speaks the server side of the editor protocol (socket messages + the HTTP
// endpoints /downloadas, /upload and /cache/files) for a single user, with
// every conversion done locally by x2t. Message shapes follow the official
// server (ONLYOFFICE/server, DocsCoServer.js and canvasservice.js, v9.3.1).

import { listen } from './wire.js';
import { FORMAT_CANVAS, extensionForFormat, extensionForImageType, mimeForExtension } from './formats.js';
import { ENCODING_UTF8, toUtf8 } from './text-encoding.js';

// Values a Community Edition server reports (server/Common/sources/license.js).
const LICENSE_SUCCESS = 3;
const RIGHTS_EDIT = 1;

// `savetype` of /downloadas: big documents arrive split in parts.
const SaveType = { PartStart: 0, Part: 1, Complete: 2, CompleteAll: 3 };

// x2t exit codes; the official server reports them to the editor negated
// (c_oAscServerError in server/Common/sources/constants.js).
const X2T_ERROR = { Convert: 80, NeedParams: 89, Drm: 90, Password: 91 };
const ERROR_CONVERT = -X2T_ERROR.Convert;

const serverError = (error) =>
  error.exitCode >= 80 && error.exitCode <= 93 ? -error.exitCode : ERROR_CONVERT;

// Settings the editor may attach to an open/save command, passed on to x2t.
const conversionParams = ({ codepage, delimiter, delimiterChar, password, lcid }) => ({
  codepage,
  delimiter,
  delimiterChar,
  password,
  lcid,
});

// "Force save": the user pressed Save in the editor (docscoapicommon.js).
const FORCE_SAVE_BUTTON = 1;
const COMMAND_NO_ERROR = 0;

// The single user gets this suffix appended to their id, as the server does.
const INDEX_USER = 1;

const json = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export class DocSession {
  #key;
  #source;
  #converter;
  #build;
  #onSaveRequest;
  #wire;

  #socketId = null;
  #baseUrl = null;
  #userId = null;

  #files = new Map(); // path under cache/files/<key>/ -> Uint8Array
  #downloadNames = new Map(); // path of a converted document -> file name to save it as
  #changesIndex = 0;
  #locks = {};
  #saveParts = new Map(); // savekey -> Uint8Array[]
  #counter = 0;

  /**
   * @param {object} options
   * @param {string} options.key        document.key given to the editor
   * @param {{ fileType: string, data: Uint8Array }} options.source  the file being opened
   * @param {{ convert: Function }} options.converter  see x2t/x2t-client.js
   * @param {{ version: string, number: number }} options.build  must match the editor build
   * @param {() => Promise<void>} [options.onSaveRequest]  the user pressed Save inside the editor
   */
  constructor({ key, source, converter, build, onSaveRequest }) {
    this.#key = key;
    this.#source = source;
    this.#converter = converter;
    this.#build = build;
    this.#onSaveRequest = onSaveRequest;
    this.#wire = listen(key, {
      onSocket: (msg) => this.#onSocket(msg),
      onHttp: (req) => this.#onHttp(req),
    });
  }

  close() {
    if (this.#socketId) this.#wire.sendSocket(this.#socketId, 'disconnect');
    this.#wire.close();
    this.#files.clear();
    this.#saveParts.clear();
  }

  // ---------------------------------------------------------------- socket

  #send(message) {
    this.#wire.sendSocket(this.#socketId, 'message', message);
  }

  #onSocket({ socketId, type, data, baseUrl }) {
    if (type === 'connect') {
      this.#socketId = socketId;
      this.#baseUrl = baseUrl;
      this.#wire.sendSocket(socketId, 'connect');
      this.#sendLicense();
    } else if (type === 'message' && socketId === this.#socketId) {
      this.#onMessage(data);
    }
  }

  #onMessage(message) {
    switch (message.type) {
      case 'auth':
        return this.#auth(message);
      case 'isSaveLock':
        return this.#send({ type: 'saveLock', saveLock: false });
      case 'saveChanges':
        return this.#saveChanges(message);
      case 'getLock':
        return this.#getLock(message);
      case 'unLockDocument':
        if (message.releaseLocks) this.#locks = {};
        return;
      case 'openDocument':
        return this.#command(message.message);
      case 'forceSaveStart':
        return this.#forceSave();
      case 'unSaveLock':
      case 'cursor':
      case 'getMessages':
      case 'extendSession':
      case 'authChangesAck':
      case 'close':
        return; // nothing to do with a single local user
      case 'clientLog':
        return console.warn('[editor]', message.level, message.msg);
      default:
        console.warn('[doc-server] unhandled message', message.type, message);
    }
  }

  #sendLicense() {
    this.#send({
      type: 'license',
      license: {
        type: LICENSE_SUCCESS,
        light: false,
        mode: 0,
        rights: RIGHTS_EDIT,
        buildVersion: this.#build.version,
        buildNumber: this.#build.number,
        protectionSupport: true,
        isAnonymousSupport: true,
        liveViewerSupport: true,
        branding: false,
        customization: false,
        advancedApi: false,
      },
    });
  }

  #auth(message) {
    const firstAuth = this.#userId === null;
    this.#userId = `${message.user.id}${INDEX_USER}`;

    this.#send({
      type: 'auth',
      result: 1,
      sessionId: this.#socketId,
      sessionTimeConnect: Date.now(),
      participants: [
        {
          id: this.#userId,
          idOriginal: message.user.id,
          username: message.user.username,
          indexUser: INDEX_USER,
          view: false,
          isLiveViewer: false,
        },
      ],
      messages: [],
      locks: this.#locks,
      indexUser: INDEX_USER,
      hasForgotten: false,
      g_cAscSpellCheckUrl: '',
      buildVersion: this.#build.version,
      buildNumber: this.#build.number,
      licenseType: LICENSE_SUCCESS,
      settings: {
        spellcheckerUrl: '',
        reconnection: { attempts: 50, delay: 2000 },
        binaryChanges: false,
        websocketMaxPayloadSize: 1572864,
        maxChangesSize: 0,
      },
      openedAt: Date.now(),
    });

    // A re-auth after a reconnection must not reload the document.
    if (firstAuth && message.openCmd) this.#openDocument(message.openCmd);
  }

  // Commands the editor sends over the socket (the rest go to /downloadas).
  #command(cmd) {
    switch (cmd?.c) {
      case 'reopen': // the user answered the encoding/delimiter or password dialog
        return this.#openDocument(cmd);
      default:
        // TODO(phase 2): `imgurls` (images pasted or inserted by URL). Needs a
        // decision first: fetching a remote image is a request to a third party.
        console.warn('[doc-server] unsupported command', cmd?.c);
        this.#sendResult(cmd?.c, 'err', ERROR_CONVERT);
    }
  }

  #sendResult(type, status, data, extra = {}) {
    this.#send({ type: 'documentOpen', data: { type, status, data, ...extra } });
  }

  // `cmd.c` is 'open', or 'reopen' when it carries the answers to a dialog.
  async #openDocument(cmd) {
    const { fileType, data: source } = this.#source;
    try {
      const { data, media } = await this.#converter.convert({
        fromExt: fileType,
        toExt: 'bin',
        ...this.#decoded(source, conversionParams(cmd)),
      });
      this.#files.set('Editor.bin', data);
      for (const [name, bytes] of Object.entries(media)) this.#files.set(`media/${name}`, bytes);

      const urls = {};
      for (const path of this.#files.keys()) urls[path] = this.#fileUrl(path);
      this.#sendResult(cmd.c, 'ok', urls, { openedAt: Date.now() });
    } catch (error) {
      if (error.exitCode === X2T_ERROR.NeedParams) {
        // csv/txt: the editor previews the raw file and asks encoding and delimiter.
        this.#files.set(`origin.${fileType}`, source);
        return this.#sendResult(cmd.c, 'needparams', this.#fileUrl(`origin.${fileType}`));
      }
      if (error.exitCode === X2T_ERROR.Drm || error.exitCode === X2T_ERROR.Password) {
        return this.#sendResult(cmd.c, 'needpassword', -error.exitCode);
      }
      console.error('[doc-server] could not open the document', error, error.x2tLog);
      this.#sendResult(cmd.c, 'err', serverError(error));
    }
  }

  // The source and settings for x2t. Text in the encoding the user picked
  // (csv/txt dialog) is turned into UTF-8 first: see text-encoding.js.
  #decoded(source, params) {
    const data = params.codepage == null ? null : toUtf8(source, params.codepage);
    // No encoding to apply, or one the browser lacks: x2t gets the file as it is.
    if (!data) return { data: source, params: { formatTo: FORMAT_CANVAS, ...params } };
    return { data, params: { formatTo: FORMAT_CANVAS, ...params, codepage: ENCODING_UTF8 } };
  }

  // Changes are acknowledged, not stored: the document is rebuilt from the
  // editor's full binary on every save (see #downloadAs), never from changes.
  #saveChanges(message) {
    const count = JSON.parse(message.changes).length;
    const startIndex = this.#changesIndex;
    this.#changesIndex += count;

    if (!message.endSaveChanges) {
      return this.#send({ type: 'savePartChanges', changesIndex: startIndex, syncChangesIndex: this.#changesIndex });
    }
    if (message.releaseLocks) this.#locks = {};
    this.#send({
      type: 'unSaveLock',
      index: message.startSaveChanges ? startIndex : -1,
      time: Date.now(),
      syncChangesIndex: this.#changesIndex,
    });
  }

  // Save button or Ctrl+S inside the editor. A real server would now write
  // the file to its storage; ours asks the host to save it to the user's disk.
  async #forceSave() {
    const time = Date.now();
    this.#send({ type: 'forceSaveStart', messages: { code: COMMAND_NO_ERROR, time } });
    const success = await Promise.resolve(this.#onSaveRequest?.()).then(() => true, () => false);
    this.#send({ type: 'forceSave', messages: { type: FORCE_SAVE_BUTTON, time, success } });
  }

  // Single user: every requested lock is granted.
  #getLock({ block: blocks }) {
    for (const block of blocks) {
      this.#locks[block.guid || block] = { time: Date.now(), user: this.#userId, block };
    }
    this.#send({ type: 'getLock', locks: this.#locks });
  }

  // ------------------------------------------------------------------ http

  #fileUrl(path) {
    return `${this.#baseUrl}cache/files/${encodeURIComponent(this.#key)}/${path}`;
  }

  async #onHttp(request) {
    switch (request.endpoint) {
      case 'cache/files':
        return this.#serveFile(decodeURIComponent(request.path));
      case 'downloadas':
        return this.#downloadAs(JSON.parse(request.query.cmd), new Uint8Array(request.body));
      case 'upload':
        return this.#upload(request.contentType, new Uint8Array(request.body));
      default:
        return { status: 404 };
    }
  }

  #serveFile(path) {
    const data = this.#files.get(path);
    if (!data) return { status: 404 };
    const headers = { 'Content-Type': mimeForExtension(path.split('.').pop()) };
    // A converted document is for saving, under the name the editor gave it.
    // (Without this the browser would show a txt instead of downloading it.)
    const name = this.#downloadNames.get(path);
    if (name) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    return { headers, body: data };
  }

  // The editor posts its whole document in the internal binary format and
  // expects the converted file's URL back through the socket.
  #downloadAs(cmd, body) {
    const first = cmd.savetype === SaveType.PartStart || cmd.savetype === SaveType.CompleteAll;
    const saveKey = first ? `save${++this.#counter}` : cmd.savekey;
    const parts = this.#saveParts.get(saveKey) ?? [];
    parts.push(body);
    this.#saveParts.set(saveKey, parts);

    if (cmd.savetype === SaveType.Complete || cmd.savetype === SaveType.CompleteAll) {
      this.#saveParts.delete(saveKey);
      this.#convertAndPublish(cmd, parts, saveKey);
    }
    return json({ type: 'save', status: 'ok', data: saveKey });
  }

  async #convertAndPublish(cmd, parts, saveKey) {
    try {
      const ext = extensionForFormat(cmd.outputformat);
      if (!ext) throw new Error(`unsupported output format ${cmd.outputformat}`);

      const media = {};
      for (const [path, bytes] of this.#files) {
        if (path.startsWith('media/')) media[path.slice('media/'.length)] = bytes;
      }
      const { data } = await this.#converter.convert({
        data: new Uint8Array(await new Blob(parts).arrayBuffer()),
        fromExt: 'bin',
        toExt: ext,
        media,
        params: {
          formatTo: cmd.outputformat,
          lcid: cmd.lcid,
          jsonParams: cmd.jsonparams && JSON.stringify(cmd.jsonparams),
          // csv and txt: what the user chose in the editor's dialog.
          codepage: cmd.codepage,
          delimiter: cmd.delimiter,
          delimiterChar: cmd.delimiterChar,
        },
      });

      const path = `output/${saveKey}/document.${ext}`;
      this.#files.set(path, data);
      if (cmd.title) this.#downloadNames.set(path, cmd.title);
      this.#sendResult('save', 'ok', this.#fileUrl(path), { filetype: ext });
    } catch (error) {
      console.error('[doc-server] could not convert the document', error, error.x2tLog);
      this.#sendResult('save', 'err', serverError(error));
    }
  }

  // An image inserted from the user's disk: keep it in memory, hand back its URL.
  #upload(contentType, body) {
    const ext = extensionForImageType(contentType);
    if (!ext) return { status: 415 };
    const path = `media/upload${++this.#counter}.${ext}`;
    this.#files.set(path, body);
    return json({ [path]: this.#fileUrl(path) });
  }
}
