// The API itself (worker/), run locally: docker compose -f compose.api.yaml up -d api
// The dev server proxies /api to it. Skipped when it is not running.
import { test, expect } from '@playwright/test';

const ORIGIN = { Origin: 'http://localhost' };

test.beforeEach(async ({ request }) => {
  const health = await request.get('/api/v1/health').catch(() => null);
  test.skip(health?.status() !== 200, 'the API is not running (compose.api.yaml)');
});

test('accepts what the page sends', async ({ request }) => {
  const post = (kind, data) => request.post(`/api/v1/${kind}`, { headers: ORIGIN, data });
  expect((await post('usage', { event: 'open', detail: 'docx' })).status()).toBe(204);
  expect((await post('rating', { score: 2, comment: 'Bien, pero lento' })).status()).toBe(204);
  expect((await post('report', { message: 'No guarda', context: { format: 'docx' } })).status()).toBe(204);
  expect((await post('error', { action: 'save', format: 'docx', message: 'x2t 89' })).status()).toBe(204);
});

test('refuses anything else', async ({ request }) => {
  const post = (kind, data, headers = ORIGIN) => request.post(`/api/v1/${kind}`, { headers, data });
  expect((await post('usage', { event: 'open', detail: 'exe' })).status()).toBe(400);
  expect((await post('usage', { event: 'login' })).status()).toBe(400);
  expect((await post('rating', { score: 5 })).status()).toBe(400);
  expect((await post('report', { message: '   ' })).status()).toBe(400);
  expect((await post('report', { message: 'x'.repeat(20_000) })).status()).toBe(413);
  expect((await post('usage', { event: 'visit' }, { Origin: 'https://example.com' })).status()).toBe(403);
  expect((await post('usage', { event: 'visit' }, {})).status()).toBe(403);
  expect((await request.get('/api/v1/usage')).status()).toBe(405);
  expect((await post('nada', {})).status()).toBe(404);
});
