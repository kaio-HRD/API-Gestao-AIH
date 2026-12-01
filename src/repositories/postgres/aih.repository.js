const { NotImplementedError } = require('../../utils/AppError');
// const { getPool } = require('./pool');

/**
 * Stub. Contrato: ../contracts.js (AihRepository).
 * @type {import('../contracts').AihRepository}
 */
module.exports = {
  async findAll({ filters, sort, page, pageSize }) {
    // TODO: SELECT a.id, a.patient_id AS "patientId", p.name AS "patientName", a.procedure,
    //              a.procedure_code AS "procedureCode", a.specialty, a.doctor, a.requested_at AS "requestedAt",
    //              a.created_at AS "createdAt", a.cost, a.origin, a.status
    //       FROM aihs a JOIN patients p ON p.id = a.patient_id
    //       WHERE ($status IS NULL OR a.status = $status) AND ... filtros de cost/origin/specialty/procedure ...
    //         AND (a.created_at >= $createdFrom) AND (a.created_at <= $createdTo)
    //         AND search em p.name / a.id / a.procedure / a.procedure_code
    //       ORDER BY <coluna mapeada por WHITELIST a partir de sort.field> <ASC|DESC>, a.id
    //       LIMIT $pageSize OFFSET ($page - 1) * $pageSize;
    //       (nunca interpolar sort.field direto no SQL: mapear campo -> coluna)
    throw new NotImplementedError('aihRepository.findAll');
  },

  async findById(id) {
    // TODO: SELECT ... FROM aihs WHERE id = $1;
    throw new NotImplementedError('aihRepository.findById');
  },

  async findByPatient(patientId) {
    // TODO: SELECT ... FROM aihs WHERE patient_id = $1 ORDER BY created_at DESC;   (índice idx_aihs_patient_id)
    throw new NotImplementedError('aihRepository.findByPatient');
  },

  async create(aih) {
    // TODO: INSERT INTO aihs (id, patient_id, procedure, procedure_code, specialty, doctor, requested_at,
    //                         cost, origin, status)
    //       VALUES ($1, ..., $10) RETURNING *;
    //       created_at fica com o default now() do banco. Violação de PK (23505) -> o service já checa antes.
    throw new NotImplementedError('aihRepository.create');
  },

  async updateStatus(id, status) {
    // TODO: UPDATE aihs SET status = $2 WHERE id = $1 RETURNING *;   -> null se rowCount = 0
    throw new NotImplementedError('aihRepository.updateStatus');
  },

  async countByStatus() {
    // TODO: SELECT status, count(*)::int AS count FROM aihs GROUP BY status;   (índice idx_aihs_status)
    throw new NotImplementedError('aihRepository.countByStatus');
  },

  async distinctPatientIds({ origin, excludeStatuses }) {
    // TODO: SELECT DISTINCT patient_id FROM aihs WHERE origin = $1 AND status <> ALL($2::text[]);
    throw new NotImplementedError('aihRepository.distinctPatientIds');
  },

  async listDuplicateKeys({ origin, excludeStatuses }) {
    // TODO: SELECT patient_id AS "patientId", procedure_code AS "procedureCode"
    //       FROM aihs
    //       WHERE origin = $1 AND status <> ALL($2::text[])      -- mesmo filtro do índice parcial
    //       GROUP BY patient_id, procedure_code HAVING count(*) > 1;
    throw new NotImplementedError('aihRepository.listDuplicateKeys');
  },

  async findOpenByPatientAndProcedure(patientId, procedureCode, { origin, excludeStatuses }) {
    // TODO: SELECT ... FROM aihs
    //       WHERE patient_id = $1 AND procedure_code = $2 AND origin = $3 AND status <> ALL($4::text[]);
    throw new NotImplementedError('aihRepository.findOpenByPatientAndProcedure');
  },
};
