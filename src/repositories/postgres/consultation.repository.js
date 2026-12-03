const { getPool } = require('./pool');

const COLS = `id, aih_id, specialty, status, to_char(scheduled_at, 'YYYY-MM-DD') AS scheduled_at, notes`;

const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  specialty: r.specialty,
  status: r.status,
  scheduledAt: r.scheduled_at,
  notes: r.notes,
});

const UPDATABLE = { specialty: 'specialty', status: 'status', scheduledAt: 'scheduled_at', notes: 'notes' };

/** @type {import('../contracts').ConsultationRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM consultations WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByAih(aihId) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM consultations WHERE aih_id = $1 ORDER BY id`,
      [aihId],
    );
    return rows.map(mapRow);
  },

  async findByAihIds(aihIds) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM consultations WHERE aih_id = ANY($1::varchar[]) ORDER BY id`,
      [aihIds],
    );
    return rows.map(mapRow);
  },

  async count(aihId, statuses) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM consultations
        WHERE aih_id = $1 AND ($2::text[] IS NULL OR status = ANY($2::text[]))`,
      [aihId, statuses ?? null],
    );
    return rows[0].n;
  },

  async create(data) {
    const { rows } = await getPool().query(
      `INSERT INTO consultations (aih_id, specialty, status, scheduled_at, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLS}`,
      [data.aihId, data.specialty, data.status, data.scheduledAt ?? null, data.notes ?? null],
    );
    return mapRow(rows[0]);
  },

  async update(id, patch) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] === undefined) continue;
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await getPool().query(
      `UPDATE consultations SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`,
      params,
    );
    return mapRow(rows[0]) || null;
  },

  async remove(id) {
    const { rowCount } = await getPool().query('DELETE FROM consultations WHERE id = $1', [id]);
    return rowCount > 0;
  },
};
