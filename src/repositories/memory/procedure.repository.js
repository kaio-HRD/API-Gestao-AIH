const store = require('./store');
const { normalize, onlyDigits } = require('../../utils/text');

/** @type {import('../contracts').ProcedureRepository} */
module.exports = {
  async findAll({ highCost, search } = {}) {
    // Postgres: SELECT ... FROM procedures_hight_cost WHERE ... ORDER BY procedure, procedure_code
    const term = search ? normalize(search) : '';
    const digits = search && /^[\d.\-\s]+$/.test(search) ? onlyDigits(search) : '';
    const list = store.procedures
      .filter((p) => (highCost === undefined || p.highCost === highCost)
        && (!term || normalize(p.procedure).includes(term) || (digits && onlyDigits(p.procedureCode).includes(digits))))
      .sort((a, b) => a.procedure.localeCompare(b.procedure, 'pt-BR') || a.procedureCode.localeCompare(b.procedureCode));
    return store.clone(list);
  },

  async findByCode(code) {
    const found = store.procedures.find((p) => p.procedureCode === code);
    return found ? store.clone(found) : null;
  },

  async create({ procedureCode, procedure, highCost }) {
    if (store.procedures.some((p) => p.procedureCode === procedureCode)) {
      throw Object.assign(new Error('duplicate procedure_code'), { code: '23505' });
    }
    const now = new Date().toISOString();
    const record = { id: store.nextId('procedures'), procedureCode, procedure, highCost, createdAt: now, updatedAt: now };
    store.procedures.push(record);
    return store.clone(record);
  },

  async update(id, { procedure, highCost }) {
    // Postgres: UPDATE procedures_hight_cost SET ... WHERE id = $1 RETURNING *  (updated_at pelo trigger)
    const found = store.procedures.find((p) => p.id === id);
    if (!found) return null;
    if (procedure !== undefined) found.procedure = procedure;
    if (highCost !== undefined) found.highCost = highCost;
    found.updatedAt = new Date().toISOString();
    return store.clone(found);
  },
};
