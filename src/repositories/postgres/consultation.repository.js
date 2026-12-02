const { getPool } = require('./pool');

const COLS = 'id, patient_id, specialty, status, notes';

const mapRow = (r) => r && ({
  id: r.id,
  patientId: r.patient_id,
  specialty: r.specialty,
  status: r.status,
  notes: r.notes,
});

const UPDATABLE = { specialty: 'specialty', status: 'status', notes: 'notes' };

/** @type {import('../contracts').ConsultationRepository} */
module.exports = {
  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM consultations WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },

  async findByPatient(patientId) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM consultations WHERE patient_id = $1 ORDER BY id`,
      [patientId],
    );
    return rows.map(mapRow);
  },

  async count(patientId, statuses) {
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM consultations
        WHERE patient_id = $1 AND ($2::text[] IS NULL OR status = ANY($2::text[]))`,
      [patientId, statuses ?? null],
    );
    return rows[0].n;
  },

  async create(data) {
    const { rows } = await getPool().query(
      `INSERT INTO consultations (patient_id, specialty, status, notes)
       VALUES ($1, $2, $3, $4)
       RETURNING ${COLS}`,
      [data.patientId, data.specialty, data.status, data.notes ?? null],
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
};
