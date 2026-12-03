// Entry point: POST /api/v1/<kind> with a small JSON body, answered with 204.
// GET /api/v1/health answers "ok". The page sends nothing that names a person
// or a document; this Worker stores no IP address and sets no cookie.

import { LIMITS } from './events.js';
import { HttpError, checkOrigin, errorResponse, noContent, readJson } from './http.js';
import { deleteOlderThan } from './store.js';
import { ROUTES, browserOf } from './routes.js';

const PATH = /^\/api\/v1\/([a-z]+)$/;
const RETENTION_DAYS = 365;

export default {
  async fetch(request, env, ctx) {
    try {
      const kind = PATH.exec(new URL(request.url).pathname)?.[1];
      if (kind === 'health' && request.method === 'GET') return new Response('ok');
      const route = Object.hasOwn(ROUTES, kind) ? ROUTES[kind] : null;
      if (!route) throw new HttpError(404, 'not found');
      if (request.method !== 'POST') throw new HttpError(405, 'method not allowed');
      checkOrigin(request, env);
      const body = await readJson(request, LIMITS.body);
      await route({ body, env, ctx, browser: browserOf(request) });
      return noContent();
    } catch (error) {
      return errorResponse(error);
    }
  },

  async scheduled(_event, env) {
    await deleteOlderThan(env.DB, RETENTION_DAYS);
  },
};
