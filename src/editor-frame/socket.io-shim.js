/*!
 * Local stand-in for the socket.io client, part of OnlineOffice (AGPL-3.0).
 *
 * The service worker serves this file whenever the editor asks for
 * web-apps/vendor/socketio/socket.io.min.js. It offers the slice of the public
 * socket.io API that the ONLYOFFICE SDK uses, but instead of opening a network
 * connection it talks to the Document Server emulated in the host page
 * (src/server/) over a BroadcastChannel. See src/server/wire.js for the format.
 *
 * Same UMD wrapper as the real library: the editor loads it through RequireJS.
 */
(function (root, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') module.exports = factory();
  else if (typeof define === 'function' && define.amd) define(factory);
  else (typeof globalThis !== 'undefined' ? globalThis : root || self).io = factory();
})(this, function () {
  'use strict';

  var CONNECT_TIMEOUT_MS = 5000;

  // The SDK only passes options; `path` is "<server root>/doc/<key>/c".
  function parseEndpoint(path) {
    var url = new URL(path, location.href);
    var match = /^(.*\/)doc\/([^/]+)\/c\/?$/.exec(url.pathname);
    return match && { baseUrl: url.origin + match[1], docKey: decodeURIComponent(match[2]) };
  }

  function LocalSocket(options) {
    var self = this;
    this.auth = options.auth || {};
    this.connected = false;
    this.id = null;
    this._listeners = {};
    this._endpoint = parseEndpoint(options.path || '');
    this._socketId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this._connectTimer = null;

    // Manager facade: the SDK tunes reconnection through it. A local channel
    // cannot drop, so these only have to exist.
    var managerListeners = {};
    this.io = {
      opts: { transports: options.transports || [] },
      on: function (event, callback) {
        (managerListeners[event] = managerListeners[event] || []).push(callback);
        return this;
      },
      reconnectionAttempts: function () { return this; },
      reconnectionDelay: function () { return this; },
      reconnectionDelayMax: function () { return this; },
    };

    if (this._endpoint) {
      this._channel = new BroadcastChannel('onlineoffice:doc:' + this._endpoint.docKey);
      this._channel.onmessage = function (event) { self._onWire(event.data); };
    }
    setTimeout(function () { self.connect(); }, 0);
  }

  LocalSocket.prototype.on = function (event, callback) {
    (this._listeners[event] = this._listeners[event] || []).push(callback);
    return this;
  };

  LocalSocket.prototype.off = function (event, callback) {
    var list = this._listeners[event] || [];
    this._listeners[event] = callback ? list.filter(function (cb) { return cb !== callback; }) : [];
    return this;
  };

  LocalSocket.prototype._fire = function (event, arg) {
    (this._listeners[event] || []).slice().forEach(function (callback) { callback(arg); });
  };

  LocalSocket.prototype._post = function (type, data) {
    this._channel.postMessage({
      to: 'server',
      kind: 'socket',
      socketId: this._socketId,
      type: type,
      data: data,
      baseUrl: this._endpoint.baseUrl,
    });
  };

  LocalSocket.prototype._onWire = function (message) {
    if (!message || message.to !== 'client' || message.socketId !== this._socketId) return;
    if (message.type === 'connect') {
      clearTimeout(this._connectTimer);
      this.connected = true;
      this.id = this._socketId;
      this._fire('connect');
    } else if (message.type === 'message') {
      this._fire('message', message.data);
    } else if (message.type === 'disconnect') {
      this.connected = false;
      this._fire('disconnect', 'io server disconnect');
    }
  };

  LocalSocket.prototype.connect = function () {
    var self = this;
    if (this.connected) return this;
    if (!this._endpoint) {
      this._fire('connect_error', new Error('unexpected socket path'));
      return this;
    }
    clearTimeout(this._connectTimer);
    this._connectTimer = setTimeout(function () {
      self._fire('connect_error', new Error('the local document server did not answer'));
    }, CONNECT_TIMEOUT_MS);
    this._post('connect');
    return this;
  };
  LocalSocket.prototype.open = LocalSocket.prototype.connect;

  LocalSocket.prototype.emit = function (event, data) {
    if (event === 'message' && this._endpoint) this._post('message', data);
    return this;
  };

  LocalSocket.prototype.send = function (data) {
    return this.emit('message', data);
  };

  LocalSocket.prototype.disconnect = function () {
    clearTimeout(this._connectTimer);
    if (this.connected) {
      this.connected = false;
      this._post('disconnect');
      this._fire('disconnect', 'io client disconnect');
    }
    return this;
  };
  LocalSocket.prototype.close = LocalSocket.prototype.disconnect;

  function io(urlOrOptions, maybeOptions) {
    var options = typeof urlOrOptions === 'object' && urlOrOptions ? urlOrOptions : maybeOptions || {};
    return new LocalSocket(options);
  }
  io.io = io;
  io.connect = io;
  io.Socket = LocalSocket;

  return io;
});
