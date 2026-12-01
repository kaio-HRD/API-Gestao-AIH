const { NotImplementedError } = require('../../utils/AppError');
// const { getPool } = require('./pool');

/**
 * Stub. Contrato: ../contracts.js (ContactRepository).
 * @type {import('../contracts').ContactRepository}
 */
module.exports = {
  async findByPatient(patientId) {
    // TODO: SELECT id, patient_id AS "patientId", aih_id AS "aihId", reason, outcome, notes, created_at AS "createdAt"
    //       FROM contact_attempts WHERE patient_id = $1 ORDER BY created_at DESC;
    throw new NotImplementedError('contactRepository.findByPatient');
  },

  async countByReason(patientId) {
    // TODO: SELECT reason, count(*)::int AS count FROM contact_attempts WHERE patient_id = $1 GROUP BY reason;
    //       (índice idx_contact_attempts_patient_reason)
    // Atenção à concorrência: para garantir o limite sob requisições simultâneas, faça o count + insert
    // numa transação (ex.: SELECT ... FOR UPDATE na linha do paciente) ao implementar o create.
    throw new NotImplementedError('contactRepository.countByReason');
  },

  async create(data) {
    // TODO: INSERT INTO contact_attempts (patient_id, aih_id, reason, outcome, notes) VALUES (...) RETURNING ...;
    //       created_at = now() no banco.
    throw new NotImplementedError('contactRepository.create');
  },
};
