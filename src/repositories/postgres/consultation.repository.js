const { NotImplementedError } = require('../../utils/AppError');
// const { getPool } = require('./pool');

/**
 * Stub. Contrato: ../contracts.js (ConsultationRepository).
 * @type {import('../contracts').ConsultationRepository}
 */
module.exports = {
  async findById(id) {
    // TODO: SELECT id, patient_id AS "patientId", specialty, status, notes FROM consultations WHERE id = $1;
    throw new NotImplementedError('consultationRepository.findById');
  },

  async findByPatient(patientId) {
    // TODO: SELECT ... FROM consultations WHERE patient_id = $1 ORDER BY id;
    throw new NotImplementedError('consultationRepository.findByPatient');
  },

  async count(patientId, statuses) {
    // TODO: SELECT count(*)::int FROM consultations WHERE patient_id = $1 AND ($2::text[] IS NULL OR status = ANY($2));
    throw new NotImplementedError('consultationRepository.count');
  },

  async create(data) {
    // TODO: INSERT INTO consultations (patient_id, specialty, status, notes) VALUES (...) RETURNING ...;
    throw new NotImplementedError('consultationRepository.create');
  },

  async update(id, patch) {
    // TODO: UPDATE consultations SET <colunas do patch>, updated_at = now() WHERE id = $1 RETURNING ...;
    throw new NotImplementedError('consultationRepository.update');
  },
};
