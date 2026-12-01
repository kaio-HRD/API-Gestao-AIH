const { NotImplementedError } = require('../../utils/AppError');
// const { getPool } = require('./pool');

/**
 * Stub. Contrato: ../contracts.js (PatientRepository).
 * Lembrete: colunas snake_case (birth_date, mother_name) -> camelCase no retorno; cpf volta com 11 dígitos.
 * @type {import('../contracts').PatientRepository}
 */
module.exports = {
  async findAll({ search, page, pageSize }) {
    // TODO: SELECT id, name, cpf, birth_date AS "birthDate", mother_name AS "motherName", service
    //       FROM patients
    //       WHERE ($1::text IS NULL OR unaccent(name) ILIKE unaccent('%' || $1 || '%') OR cpf LIKE '%' || $2 || '%')
    //       ORDER BY name LIMIT $3 OFFSET $4;
    //       + SELECT count(*) com o mesmo WHERE. (Para unaccent: CREATE EXTENSION unaccent;)
    throw new NotImplementedError('patientRepository.findAll');
  },

  async findById(id) {
    // TODO: SELECT ... FROM patients WHERE id = $1;   -> retornar null se não houver linha
    throw new NotImplementedError('patientRepository.findById');
  },
};
