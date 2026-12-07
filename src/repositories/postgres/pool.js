// Pool do "pg", criado sob demanda (só quando um repositório Postgres realmente consulta o banco).
let pool;

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    const env = require('../../config/env');
    pool = new Pool({ connectionString: env.DATABASE_URL });
    // Sem este listener, um erro em conexão ociosa (queda do banco, restart) derruba o processo.
    pool.on('error', (err) => console.error('[pg] erro em conexão ociosa:', err.message));
  }
  return pool;
}

/**
 * Executa uma query informando QUEM está agindo ao banco, para o trigger de histórico de status
 * (trg_aihs_status_history) gravar o responsável. As variáveis valem só dentro da transação (set_config local),
 * então não vazam para outras requisições do pool. Sem `actor`, é uma query comum (changed_by_* fica NULL).
 *
 * @param {{id: string|number, name: string}|null|undefined} actor
 */
async function queryAsActor(actor, sql, params) {
  const pool = getPool();
  if (!actor) return pool.query(sql, params);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.user_id', $1, true), set_config('app.user_name', $2, true)",
      [String(actor.id ?? ''), String(actor.name ?? '')],
    );
    const res = await client.query(sql, params);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Executa `fn(client)` numa única transação (BEGIN ... COMMIT; ROLLBACK se `fn` lançar erro), para operações com
 * vários comandos que precisam ser atômicas (SELECT ... FOR UPDATE + escritas). Com `actor`, define app.user_id /
 * app.user_name na transação (set_config local), como queryAsActor, para o trigger do histórico de status gravar o
 * responsável por qualquer UPDATE de status feito dentro dela. Sem `actor`, é só uma transação.
 *
 * @template T
 * @param {{id: string|number, name: string}|null|undefined} actor
 * @param {(client: import('pg').PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withActorTransaction(actor, fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    if (actor) {
      await client.query(
        "SELECT set_config('app.user_id', $1, true), set_config('app.user_name', $2, true)",
        [String(actor.id ?? ''), String(actor.name ?? '')],
      );
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { getPool, queryAsActor, withActorTransaction };
