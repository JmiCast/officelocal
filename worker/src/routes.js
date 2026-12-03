// One handler per kind of message. Each validates against src/events.js,
// stores, and decides whether the maintainer hears about it.

import { coarseBrowser } from './browser.js';
import { ERROR_ACTIONS, LIMITS, USAGE_EVENTS } from './events.js';
import { HttpError, oneOf, text } from './http.js';
import { notify } from './notify.js';
import { addError, addRating, addReport, addUsage } from './store.js';

const FACES = { 1: ':(', 2: ':|', 3: ':)' };

export async function usage({ body, env }) {
  const event = oneOf(body.event, Object.keys(USAGE_EVENTS));
  const detail = oneOf(body.detail ?? '', USAGE_EVENTS[event]);
  await addUsage(env.DB, event, detail);
}

export async function rating({ body, env, ctx, browser }) {
  const score = oneOf(body.score, [1, 2, 3]);
  const comment = text(body.comment, LIMITS.comment);
  await addRating(env.DB, { score, comment, browser });
  if (score === 1 || comment) {
    ctx.waitUntil(notify(env, `Valoración ${FACES[score]} (${browser})${comment ? `\n\n${comment}` : ''}`));
  }
}

export async function report({ body, env, ctx, browser }) {
  const message = text(body.message, LIMITS.message, { required: true });
  let context = null;
  if (body.context !== undefined && body.context !== null) {
    if (typeof body.context !== 'object' || Array.isArray(body.context)) throw new HttpError(400, 'expected an object');
    context = JSON.stringify(body.context);
    if (context.length > LIMITS.context) throw new HttpError(400, 'context too long');
  }
  await addReport(env.DB, { message, context, browser });
  ctx.waitUntil(notify(env, `Reporte de un problema (${browser})\n\n${message}${context ? `\n\n${context}` : ''}`));
}

export async function error({ body, env, ctx, browser }) {
  const action = oneOf(body.action, ERROR_ACTIONS);
  const format = oneOf(body.format ?? '', ['', ...USAGE_EVENTS.open, 'pdf']);
  const message = text(body.message, LIMITS.errorMessage, { required: true });
  const detail = text(body.detail, LIMITS.errorDetail);
  const seen = await addError(env.DB, { action, format, message, detail, browser });
  // The first of each kind per day; the count is in the table.
  if (seen === 1) ctx.waitUntil(notify(env, `Error en «${action}»${format ? ` (.${format})` : ''}, ${browser}\n\n${message}`));
}

export const ROUTES = { usage, rating, report, error };

export function browserOf(request) {
  return coarseBrowser(request.headers.get('User-Agent') ?? '');
}
