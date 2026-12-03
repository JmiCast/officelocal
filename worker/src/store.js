// The D1 queries. Times are UTC; ratings and reports keep minutes, not seconds.

const now = () => new Date().toISOString();
const day = () => now().slice(0, 10);
const minute = () => now().slice(0, 16);

export function addUsage(db, event, detail) {
  return db
    .prepare(
      `INSERT INTO usage (day, event, detail, count) VALUES (?1, ?2, ?3, 1)
       ON CONFLICT (day, event, detail) DO UPDATE SET count = count + 1`,
    )
    .bind(day(), event, detail)
    .run();
}

export function addRating(db, { score, comment, browser }) {
  return db
    .prepare('INSERT INTO ratings (created, score, comment, browser) VALUES (?1, ?2, ?3, ?4)')
    .bind(minute(), score, comment, browser)
    .run();
}

export function addReport(db, { message, context, browser }) {
  return db
    .prepare('INSERT INTO reports (created, message, context, browser) VALUES (?1, ?2, ?3, ?4)')
    .bind(minute(), message, context, browser)
    .run();
}

/** @returns {Promise<number>} how many times this error has been seen today */
export async function addError(db, { action, format, message, detail, browser }) {
  const fingerprint = `${action}|${format}|${message}`;
  const row = await db
    .prepare(
      `INSERT INTO errors (day, fingerprint, action, format, message, detail, browser, count)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1)
       ON CONFLICT (day, fingerprint) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(day(), fingerprint, action, format, message, detail, browser)
    .first();
  return row.count;
}

/** Deletes what people wrote or ran into after `days` days; counters stay. */
export function deleteOlderThan(db, days) {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  return db.batch([
    db.prepare('DELETE FROM ratings WHERE created < ?1').bind(cutoff.slice(0, 16)),
    db.prepare('DELETE FROM reports WHERE created < ?1').bind(cutoff.slice(0, 16)),
    db.prepare('DELETE FROM errors WHERE day < ?1').bind(cutoff.slice(0, 10)),
  ]);
}
