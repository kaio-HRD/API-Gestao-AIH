const { getPool } = require('./pool');

const COLS = `id, source, job, to_char(range_from, 'YYYY-MM-DD') AS range_from, to_char(range_to, 'YYYY-MM-DD') AS range_to,
  started_at, finished_at, status, fetched, inserted, updated, skipped, skipped_open, error, triggered_by`;

const toRun = (r) => r && ({
  id: Number(r.id),
  source: r.source,
  job: r.job,
  from: r.range_from,
  to: r.range_to,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  status: r.status,
  fetched: r.fetched,
  inserted: r.inserted,
  updated: r.updated,
  skipped: r.skipped,
  skippedOpen: r.skipped_open,
  error: r.error,
  triggeredBy: r.triggered_by,
});

/** Abre o registro de uma execução (status 'executando'). Devolve o id. */
async function start({ source, job, from, to, triggeredBy }) {
  const { rows } = await getPool().query(
    `INSERT INTO aih_sync_runs (source, job, range_from, range_to, triggered_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [source, job ?? null, from, to, triggeredBy ?? null],
  );
  return rows[0].id;
}

async function finish(id, d) {
  await getPool().query(
    `UPDATE aih_sync_runs
        SET status = 'ok', finished_at = now(), fetched = $2, inserted = $3, updated = $4, skipped = $5, skipped_open = $6
      WHERE id = $1`,
    [id, d.fetched, d.inserted, d.updated, d.skipped, d.skippedOpen],
  );
}

async function fail(id, message) {
  await getPool().query(
    `UPDATE aih_sync_runs SET status = 'erro', finished_at = now(), error = left($2, 500) WHERE id = $1`,
    [id, String(message ?? 'erro desconhecido')],
  );
}

/** Execuções que ficaram 'executando' porque o servidor caiu no meio: viram erro. Devolve quantas. */
async function closeInterrupted() {
  const r = await getPool().query(
    `UPDATE aih_sync_runs
        SET status = 'erro', finished_at = now(), error = 'Interrompida: o servidor reiniciou durante a execução'
      WHERE status = 'executando'`,
  );
  return r.rowCount;
}

/** Mais recentes primeiro. status: 'ok' | 'erro' | 'executando' (opcional). */
async function list({ limit = 50, status } = {}) {
  const { rows } = await getPool().query(
    `SELECT ${COLS} FROM aih_sync_runs
      WHERE ($2::text IS NULL OR status = $2)
      ORDER BY started_at DESC, id DESC
      LIMIT $1`,
    [limit, status ?? null],
  );
  return rows.map(toRun);
}

async function purge(days) {
  const r = await getPool().query(
    `DELETE FROM aih_sync_runs WHERE started_at < now() - make_interval(days => $1)`,
    [days],
  );
  return r.rowCount;
}

module.exports = { start, finish, fail, closeInterrupted, list, purge };
