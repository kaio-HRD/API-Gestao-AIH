const { getPool, queryAsActor } = require('./pool');
const { iso } = require('./helpers');

const COLS = `id, aih_id, name, category, status, scheduled_at, notes`;

const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  name: r.name,
  category: r.category,
  status: r.status,
  scheduledAt: iso(r.scheduled_at),
  notes: r.notes,
});

// Whitelist camelCase -> coluna (o patch vem do cliente, já validado pelo Zod)
const UPDATABLE = { name: 'name', category: 'category', status: 'status', scheduledAt: 'scheduled_at', notes: 'notes' };

/** @type {import('../contracts').ExamRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM exams WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByAih(aihId, { category, status } = {}) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM exams
        WHERE aih_id = $1
          AND ($2::text IS NULL OR category = $2)
          AND ($3::text IS NULL OR status = $3)
        ORDER BY id`,
      [aihId, category ?? null, status ?? null],
    );
    return rows.map(mapRow);
  },

  async findByAihIds(aihIds) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM exams WHERE aih_id = ANY($1::varchar[]) ORDER BY id`,
      [aihIds],
    );
    return rows.map(mapRow);
  },

  async count(aihId, statuses) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM exams
        WHERE aih_id = $1 AND ($2::text[] IS NULL OR status = ANY($2::text[]))`,
      [aihId, statuses ?? null],
    );
    return rows[0].n;
  },

  async countByCategory({ status, aihIds }) {
    const { rows } = await getPool().query(
      `SELECT category, count(*)::int AS count FROM exams
        WHERE status = $1 AND aih_id = ANY($2::varchar[])
        GROUP BY category`,
      [status, aihIds],
    );
    return rows;
  },

  // `actor` = usuário logado: o trigger trg_exams_status_history grava o responsável no histórico de status.
  async create(data, actor) {
    const { rows } = await queryAsActor(actor,
      `INSERT INTO exams (aih_id, name, category, status, scheduled_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${COLS}`,
      [data.aihId, data.name, data.category, data.status, data.scheduledAt ?? null, data.notes ?? null],
    );
    return mapRow(rows[0]);
  },

  async update(id, patch, actor) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] === undefined) continue; // null é valor válido (limpar scheduledAt/notes)
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await queryAsActor(actor,
      `UPDATE exams SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`, // updated_at: trigger
      params,
    );
    return mapRow(rows[0]) || null;
  },

  // O trigger grava no histórico a linha 'Removido' (com `actor`); o histórico não é apagado junto com o exame.
  async remove(id, actor) {
    const { rowCount } = await queryAsActor(actor, 'DELETE FROM exams WHERE id = $1', [id]);
    return rowCount > 0;
  },

  /** Histórico de status do exame, do mais antigo para o mais novo (inclui a linha 'Removido', se o exame foi apagado). */
  async findStatusHistory(examId) {
    const { rows } = await getPool().query(
      `SELECT id, exam_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name
         FROM exam_status_history WHERE exam_id = $1 ORDER BY changed_at, id`,
      [examId],
    );
    return rows.map((r) => ({
      id: Number(r.id), // bigserial volta como string
      examId: r.exam_id,
      aihId: r.aih_id,
      previousStatus: r.previous_status,
      status: r.status,
      changedAt: iso(r.changed_at),
      changedBy: r.changed_by_id || r.changed_by_name ? { id: r.changed_by_id, name: r.changed_by_name } : null,
    }));
  },
};
