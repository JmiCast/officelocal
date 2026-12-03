// Privacy guard shared by the smoke tests: nothing may leave our origin, no
// socket may be opened at all, and the page must not throw.
import { expect } from '@playwright/test';

export function watchPrivacy(page, baseURL) {
  const ownOrigin = new URL(baseURL).origin;
  const foreign = [];
  const errors = [];

  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('websocket', (ws) => foreign.push(ws.url()));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== ownOrigin && !['blob:', 'data:'].includes(url.protocol)) foreign.push(request.url());
  });

  return {
    assertClean() {
      expect(foreign, 'requests leaving our origin').toEqual([]);
      expect(errors, 'uncaught page errors').toEqual([]);
    },
  };
}
