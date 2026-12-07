const { getPool, queryAsActor } = require('./pool');
const { iso } = require('./helpers');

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

  async countBySpecialty({ status, aihIds }) {
    const { rows } = await getPool().query(
      `SELECT specialty, count(*)::int AS count FROM consultations
        WHERE status = $1 AND aih_id = ANY($2::varchar[])
        GROUP BY specialty`,
      [status, aihIds],
    );
    return rows;
  },

  // `actor` = usuário logado: o trigger trg_consultations_status_history grava o responsável no histórico de status.
  async create(data, actor) {
    const { rows } = await queryAsActor(actor,
      `INSERT INTO consultations (aih_id, specialty, status, scheduled_at, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLS}`,
      [data.aihId, data.specialty, data.status, data.scheduledAt ?? null, data.notes ?? null],
    );
    return mapRow(rows[0]);
  },

  async update(id, patch, actor) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] === undefined) continue;
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await queryAsActor(actor,
      `UPDATE consultations SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`,
      params,
    );
    return mapRow(rows[0]) || null;
  },

  // O trigger grava no histórico a linha 'Removido' (com `actor`); o histórico não é apagado junto com a consulta.
  async remove(id, actor) {
    const { rowCount } = await queryAsActor(actor, 'DELETE FROM consultations WHERE id = $1', [id]);
    return rowCount > 0;
  },

  /** Histórico de status da consulta, do mais antigo para o mais novo (inclui a linha 'Removido', se foi apagada). */
  async findStatusHistory(consultationId) {
    const { rows } = await getPool().query(
      `SELECT id, consultation_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name
         FROM consultation_status_history WHERE consultation_id = $1 ORDER BY changed_at, id`,
      [consultationId],
    );
    return rows.map((r) => ({
      id: Number(r.id), // bigserial volta como string
      consultationId: r.consultation_id,
      aihId: r.aih_id,
      previousStatus: r.previous_status,
      status: r.status,
      changedAt: iso(r.changed_at),
      changedBy: r.changed_by_id || r.changed_by_name ? { id: r.changed_by_id, name: r.changed_by_name } : null,
    }));
  },
};
