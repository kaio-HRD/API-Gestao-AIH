const store = require('./store');
const { normalize, onlyDigits } = require('../../utils/text');
const { paginate } = require('../../utils/pagination');

/** @type {import('../contracts').PatientRepository} */
module.exports = {
  async findAll({ search, page, pageSize }) {
    // TODO(postgres): SELECT ... FROM patients WHERE unaccent(name) ILIKE ... OR cpf LIKE ... ORDER BY name LIMIT/OFFSET
    let list = store.patients;
    if (search) {
      const term = normalize(search);
      const digits = onlyDigits(search);
      list = list.filter((p) => normalize(p.name).includes(term) ||
        (digits && ((p.cpf ?? '').includes(digits) || p.prontuario.includes(digits))));
    }
    list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return { items: store.clone(paginate(list, page, pageSize)), total: list.length };
  },

  async findById(id) {
    const found = store.patients.find((p) => p.id === id);
    return found ? store.clone(found) : null;
  },
};
