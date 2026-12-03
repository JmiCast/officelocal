// Request checks and responses shared by every route.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const noContent = () => new Response(null, { status: 204 });

export function errorResponse(error) {
  const status = error instanceof HttpError ? error.status : 500;
  if (status === 500) console.error(error);
  return new Response(status === 500 ? 'error' : error.message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/** Only our own pages may post: the Origin header must be one of ours. */
export function checkOrigin(request, env) {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim());
  if (!allowed.includes(request.headers.get('Origin'))) throw new HttpError(403, 'origin not allowed');
}

/** Reads a JSON object of at most `limit` bytes. */
export async function readJson(request, limit) {
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > limit) throw new HttpError(413, 'too large');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > limit) throw new HttpError(413, 'too large');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid json');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'expected an object');
  return body;
}

/** A string of 0..max characters (or 1..max with `required`), trimmed. */
export function text(value, max, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, 'missing text');
    return null;
  }
  if (typeof value !== 'string') throw new HttpError(400, 'expected text');
  const trimmed = value.trim();
  if (required && !trimmed) throw new HttpError(400, 'missing text');
  if (trimmed.length > max) throw new HttpError(400, 'text too long');
  return trimmed || null;
}

export function oneOf(value, allowed) {
  if (!allowed.includes(value)) throw new HttpError(400, 'unexpected value');
  return value;
}
