const { getPool } = require('./pool');
const { iso } = require('./helpers');

const COLS = 'id, aih_id, reason, outcome, notes, operator_id, operator_name, created_at';

// Namespace (1º argumento) do advisory lock; o 2º é o hash do número da AIH (hashtext devolve int4).
// Evita colidir com outros usos de advisory lock.
const LOCK_NS = 4101;

const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  reason: r.reason,
  outcome: r.outcome,
  notes: r.notes,
  operator: r.operator_id ? { id: r.operator_id, name: r.operator_name ?? r.operator_id } : null,
  createdAt: iso(r.created_at),
});

/** @type {import('../contracts').ContactRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM contact_attempts WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByAih(aihId) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM contact_attempts WHERE aih_id = $1 ORDER BY created_at DESC, id DESC`,
      [aihId],
    );
    return rows.map(mapRow);
  },

  async countByReason(aihId) {
    const { rows } = await getPool().query(
      'SELECT reason, count(*)::int AS count FROM contact_attempts WHERE aih_id = $1 GROUP BY reason',
      [aihId],
    );
    return rows;
  },

  /**
   * Conta e insere na MESMA transação, com advisory lock por AIH: dois operadores registrando ao
   * mesmo tempo para a mesma AIH são serializados e não passam do limite. AIHs diferentes
   * não se bloqueiam (nem pacientes diferentes). O lock é solto sozinho no COMMIT/ROLLBACK.
   * created_at = now() no banco (o createdAt enviado pelo service é ignorado de propósito).
   */
  async createWithinLimit(data, { limit }) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [LOCK_NS, data.aihId]);
      const { rows: [{ n }] } = await client.query(
        'SELECT count(*)::int AS n FROM contact_attempts WHERE aih_id = $1 AND reason = $2',
        [data.aihId, data.reason],
      );
      if (limit !== null && n >= limit) {
        await client.query('ROLLBACK');
        return { created: null, used: n };
      }
      const { rows } = await client.query(
        `INSERT INTO contact_attempts (aih_id, reason, outcome, notes, operator_id, operator_name)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${COLS}`,
        [data.aihId, data.reason, data.outcome, data.notes ?? '',
          data.operator?.id ?? null, data.operator?.name ?? null],
      );
      await client.query('COMMIT');
      return { created: mapRow(rows[0]), used: n };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  // Só outcome e notes são editáveis: motivo e AIH ficam fixos para não burlar o limite de tentativas.
  async update(id, patch) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries({ outcome: 'outcome', notes: 'notes' })) {
      if (patch[key] === undefined) continue;
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await getPool().query(
      `UPDATE contact_attempts SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`, // updated_at: trigger
      params,
    );
    return mapRow(rows[0]) || null;
  },

  async remove(id) {
    const { rowCount } = await getPool().query('DELETE FROM contact_attempts WHERE id = $1', [id]);
    return rowCount > 0;
  },
};
