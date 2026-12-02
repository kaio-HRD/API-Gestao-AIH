const { getPool } = require('./pool');
const { iso } = require('./helpers');

const COLS = 'id, patient_id, aih_id, reason, outcome, notes, created_at';

const mapRow = (r) => r && ({
  id: r.id,
  patientId: r.patient_id,
  aihId: r.aih_id,
  reason: r.reason,
  outcome: r.outcome,
  notes: r.notes,
  createdAt: iso(r.created_at),
});

/**
 * @type {import('../contracts').ContactRepository}
 * ATENÇÃO: o limite de tentativas (count no service + insert aqui) não é atômico; duas requisições
 * simultâneas podem passar do limite. Ver "o que falta" no README.
 */
module.exports = {
  async findByPatient(patientId) {
    const { rows } = await getPool().query(
      `SELECT ${COLS} FROM contact_attempts WHERE patient_id = $1 ORDER BY created_at DESC, id DESC`,
      [patientId],
    );
    return rows.map(mapRow);
  },

  async countByReason(patientId) {
    const { rows } = await getPool().query(
      'SELECT reason, count(*)::int AS count FROM contact_attempts WHERE patient_id = $1 GROUP BY reason',
      [patientId],
    );
    return rows;
  },

  async create(data) {
    // created_at = now() no banco (o createdAt enviado pelo service é ignorado de propósito)
    const { rows } = await getPool().query(
      `INSERT INTO contact_attempts (patient_id, aih_id, reason, outcome, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLS}`,
      [data.patientId, data.aihId ?? null, data.reason, data.outcome, data.notes ?? ''],
    );
    return mapRow(rows[0]);
  },
};
