const { NotImplementedError } = require('../../utils/AppError');
// const { getPool } = require('./pool');

/**
 * Stub. Contrato: ../contracts.js (ExamRepository).
 * @type {import('../contracts').ExamRepository}
 */
module.exports = {
  async findById(id) {
    // TODO: SELECT id, patient_id AS "patientId", name, category, status, due_date AS "dueDate", notes
    //       FROM exams WHERE id = $1;   (due_date: devolver 'YYYY-MM-DD'; configure o parser de DATE do pg)
    throw new NotImplementedError('examRepository.findById');
  },

  async findByPatient(patientId, { category, status } = {}) {
    // TODO: SELECT ... FROM exams WHERE patient_id = $1
    //         AND ($2::text IS NULL OR category = $2) AND ($3::text IS NULL OR status = $3) ORDER BY id;
    throw new NotImplementedError('examRepository.findByPatient');
  },

  async count(patientId, statuses) {
    // TODO: SELECT count(*)::int FROM exams WHERE patient_id = $1 AND ($2::text[] IS NULL OR status = ANY($2));
    throw new NotImplementedError('examRepository.count');
  },

  async countByCategory({ status, patientIds }) {
    // TODO: SELECT category, count(*)::int AS count FROM exams
    //       WHERE status = $1 AND patient_id = ANY($2::int[]) GROUP BY category;
    throw new NotImplementedError('examRepository.countByCategory');
  },

  async create(data) {
    // TODO: INSERT INTO exams (patient_id, name, category, status, due_date, notes) VALUES (...) RETURNING ...;
    throw new NotImplementedError('examRepository.create');
  },

  async update(id, patch) {
    // TODO: montar UPDATE exams SET <apenas colunas presentes em patch>, updated_at = now() WHERE id = $1 RETURNING ...;
    //       (mapear camelCase -> snake_case por whitelist)
    throw new NotImplementedError('examRepository.update');
  },

  async remove(id) {
    // TODO: DELETE FROM exams WHERE id = $1;  -> return rowCount > 0
    throw new NotImplementedError('examRepository.remove');
  },
};
