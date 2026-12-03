// What the site tells its maintainer, through the API in worker/:
// anonymous usage counters, errors the app runs into, ratings and problem
// reports. Never the document, its name or its content; no identifiers and no
// cookies. Without TELEMETRY_URL (forks) nothing is sent.

import { TELEMETRY_URL } from '../config.js';

const APP_VERSION = globalThis.VENDOR?.id ?? '';
const RECENT_ERRORS = 5;

const recentErrors = []; // offered with a problem report
const reported = new Set(); // each kind of error once per page load

async function post(kind, body) {
  if (!TELEMETRY_URL) return false;
  try {
    const response = await fetch(`${TELEMETRY_URL}/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true, // still sent if the page is closing
    });
    return response.ok;
  } catch {
    return false; // offline: the user's work never depends on this
  }
}

/** One more of `event` today (see worker/src/events.js for the list). */
export function count(event, detail = '') {
  post('usage', { event, detail });
}

/**
 * The app failed doing `action`. The message is scrubbed of the document's
 * name, in case it carried it.
 * @param {string} action  open | save | pdf | theme | editor | script
 * @param {unknown} error
 * @param {{ format?: string, name?: string | null }} [context]
 */
export function reportError(action, error, { format = '', name = null } = {}) {
  let message = String(error?.message ?? error ?? 'Error desconocido').slice(0, 500);
  if (name) message = message.replaceAll(name, '«documento»');
  recentErrors.push({ action, format, message });
  if (recentErrors.length > RECENT_ERRORS) recentErrors.shift();

  const fingerprint = `${action}|${format}|${message}`;
  if (reported.has(fingerprint)) return;
  reported.add(fingerprint);
  const stack = typeof error?.stack === 'string' ? error.stack.slice(0, 1500) : '';
  post('error', { action, format, message, detail: `${APP_VERSION}\n${stack}`.trim() });
}

/** What a problem report carries besides the user's words; shown to them first. */
export function technicalContext({ editor = '', format = '' } = {}) {
  return { version: APP_VERSION, editor, format, errors: [...recentErrors] };
}

/** @returns {Promise<boolean>} whether it arrived */
export function sendReport(message, context = null) {
  return post('report', { message, context });
}

/** @param {1 | 2 | 3} score  1 sad, 2 neutral, 3 happy */
export function sendRating(score, comment = '') {
  return post('rating', { score, comment: comment || undefined });
}
