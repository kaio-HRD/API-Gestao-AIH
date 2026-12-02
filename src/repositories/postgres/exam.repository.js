const { getPool } = require('./pool');

const COLS = `id, patient_id, name, category, status, to_char(due_date, 'YYYY-MM-DD') AS due_date, notes`;

const mapRow = (r) => r && ({
  id: r.id,
  patientId: r.patient_id,
  name: r.name,
  category: r.category,
  status: r.status,
  dueDate: r.due_date,
  notes: r.notes,
});

// Whitelist camelCase -> coluna (o patch vem do cliente, já validado pelo Zod)
const UPDATABLE = { name: 'name', category: 'category', status: 'status', dueDate: 'due_date', notes: 'notes' };

/** @type {import('../contracts').ExamRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM exams WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByPatient(patientId, { category, status } = {}) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM exams
        WHERE patient_id = $1
          AND ($2::text IS NULL OR category = $2)
          AND ($3::text IS NULL OR status = $3)
        ORDER BY id`,
      [patientId, category ?? null, status ?? null],
    );
    return rows.map(mapRow);
  },

  async count(patientId, statuses) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM exams
        WHERE patient_id = $1 AND ($2::text[] IS NULL OR status = ANY($2::text[]))`,
      [patientId, statuses ?? null],
    );
    return rows[0].n;
  },

  async countByCategory({ status, patientIds }) {
    const { rows } = await getPool().query(
      `SELECT category, count(*)::int AS count FROM exams
        WHERE status = $1 AND patient_id = ANY($2::int[])
        GROUP BY category`,
      [status, patientIds],
    );
    return rows;
  },

  async create(data) {
    const { rows } = await getPool().query(
      `INSERT INTO exams (patient_id, name, category, status, due_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${COLS}`,
      [data.patientId, data.name, data.category, data.status, data.dueDate ?? null, data.notes ?? null],
    );
    return mapRow(rows[0]);
  },

  async update(id, patch) {
    const sets = [];
    const params = [id];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (patch[key] === undefined) continue; // null é valor válido (limpar dueDate/notes)
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
    if (!sets.length) return this.findById(id);
    const { rows } = await getPool().query(
      `UPDATE exams SET ${sets.join(', ')} WHERE id = $1 RETURNING ${COLS}`, // updated_at: trigger
      params,
    );
    return mapRow(rows[0]) || null;
  },

  async remove(id) {
    const { rowCount } = await getPool().query('DELETE FROM exams WHERE id = $1', [id]);
    return rowCount > 0;
  },
};
