// The "wire" between the unmodified editor and our in-page Document Server.
//
// There is one BroadcastChannel per open document, named after its key. Two
// kinds of traffic travel on it, both addressed with a `to` field:
//
//   socket  editor iframe (editor-frame/socket.io-shim.js) <-> server
//     to server: { to:'server', kind:'socket', socketId, type:'connect', baseUrl }
//                { to:'server', kind:'socket', socketId, type:'message', data }
//                { to:'server', kind:'socket', socketId, type:'disconnect' }
//     to client: { to:'client', kind:'socket', socketId, type:'connect' | 'message' | 'disconnect', data }
//
//   http    service worker (sw.js) <-> server
//     to server: { to:'server', kind:'http', id, method, endpoint, path, query, contentType, body }
//     to sw:     { to:'http-client', id, status, headers, body }
//
// The channel name is the only thing the three parties must agree on; the
// shim and the service worker are classic scripts, so they repeat it.

export const channelName = (docKey) => `onlineoffice:doc:${docKey}`;

/**
 * Server end of the wire for one document.
 * @param {string} docKey
 * @param {{ onSocket: (msg: object) => void, onHttp: (req: object) => Promise<{status?: number, headers?: object, body?: any}> }} handlers
 */
export function listen(docKey, { onSocket, onHttp }) {
  const channel = new BroadcastChannel(channelName(docKey));

  channel.onmessage = async ({ data: msg }) => {
    if (msg?.to !== 'server') return;
    if (msg.kind === 'socket') {
      onSocket(msg);
    } else if (msg.kind === 'http') {
      let reply;
      try {
        reply = await onHttp(msg);
      } catch (error) {
        console.error('[doc-server] http handler failed', error);
        reply = { status: 500, body: String(error?.message ?? error) };
      }
      channel.postMessage({ to: 'http-client', id: msg.id, status: 200, headers: {}, body: null, ...reply });
    }
  };

  return {
    sendSocket(socketId, type, data) {
      channel.postMessage({ to: 'client', kind: 'socket', socketId, type, data });
    },
    close() {
      channel.close();
    },
  };
}
